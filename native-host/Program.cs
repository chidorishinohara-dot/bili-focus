using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal static class Program
{
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private static readonly object WriteLock = new object();
    private static readonly object SessionLock = new object();
    private static readonly IntPtr Topmost = new IntPtr(-1);
    private static readonly IntPtr NotTopmost = new IntPtr(-2);
    private const uint NoMove = 0x0002;
    private const uint NoSize = 0x0001;
    private const uint ShowWindow = 0x0040;
    private const uint FlashAll = 0x00000003;

    private static bool sessionActive;
    private static IntPtr focusWindow = IntPtr.Zero;
    private static DateTime lostFocusAt = DateTime.MinValue;
    private static Thread monitorThread;

    public static void Main()
    {
        monitorThread = new Thread(MonitorFocus);
        monitorThread.IsBackground = true;
        monitorThread.Start();

        try
        {
            while (true)
            {
                Dictionary<string, object> message = ReadMessage();
                if (message == null)
                {
                    break;
                }
                HandleMessage(message);
            }
        }
        catch (Exception exception)
        {
            SendState("error", exception.Message);
        }
        finally
        {
            EndSession("host_disconnected");
        }
    }

    private static void HandleMessage(Dictionary<string, object> message)
    {
        object typeValue;
        string type = message.TryGetValue("type", out typeValue) ? Convert.ToString(typeValue) : "";

        switch (type)
        {
            case "start_session":
                StartSession();
                break;
            case "end_session":
                EndSession("manual");
                break;
            case "heartbeat":
                SendState("heartbeat", null);
                break;
            default:
                SendState("unknown_message", type);
                break;
        }
    }

    private static void StartSession()
    {
        lock (SessionLock)
        {
            focusWindow = GetForegroundWindow();
            if (focusWindow == IntPtr.Zero)
            {
                SendState("error", "No foreground window was found.");
                return;
            }

            sessionActive = true;
            lostFocusAt = DateTime.MinValue;
            SetWindowPos(focusWindow, Topmost, 0, 0, 0, 0, NoMove | NoSize | ShowWindow);
        }
        SendState("started", null);
    }

    private static void EndSession(string reason)
    {
        IntPtr window;
        lock (SessionLock)
        {
            window = focusWindow;
            sessionActive = false;
            focusWindow = IntPtr.Zero;
            lostFocusAt = DateTime.MinValue;
        }

        if (window != IntPtr.Zero && IsWindow(window))
        {
            SetWindowPos(window, NotTopmost, 0, 0, 0, 0, NoMove | NoSize | ShowWindow);
        }
        SendState("ended", reason);
    }

    private static void MonitorFocus()
    {
        while (true)
        {
            Thread.Sleep(250);

            IntPtr target;
            lock (SessionLock)
            {
                if (!sessionActive)
                {
                    continue;
                }
                target = focusWindow;
            }

            if (target == IntPtr.Zero || !IsWindow(target))
            {
                EndSession("window_closed");
                continue;
            }

            IntPtr foreground = GetForegroundWindow();
            if (foreground == target)
            {
                lostFocusAt = DateTime.MinValue;
                continue;
            }

            if (IsProtectedWindow(foreground))
            {
                lostFocusAt = DateTime.MinValue;
                continue;
            }

            if (lostFocusAt == DateTime.MinValue)
            {
                lostFocusAt = DateTime.UtcNow;
                continue;
            }

            if ((DateTime.UtcNow - lostFocusAt).TotalMilliseconds < 900)
            {
                continue;
            }

            SetWindowPos(target, Topmost, 0, 0, 0, 0, NoMove | NoSize | ShowWindow);
            bool focused = SetForegroundWindow(target);
            if (!focused)
            {
                Flash(target);
            }
            lostFocusAt = DateTime.UtcNow;
            SendState("refocused", focused ? null : "Windows requested attention instead of granting focus.");
        }
    }

    private static bool IsProtectedWindow(IntPtr window)
    {
        if (window == IntPtr.Zero)
        {
            return true;
        }

        uint processId;
        GetWindowThreadProcessId(window, out processId);
        if (processId == 0)
        {
            return true;
        }

        try
        {
            string name = Process.GetProcessById((int)processId).ProcessName.ToLowerInvariant();
            return name == "taskmgr" ||
                   name == "procexp" ||
                   name == "procexp64" ||
                   name == "securityhealthhost" ||
                   name == "logonui" ||
                   name == "consent";
        }
        catch
        {
            return true;
        }
    }

    private static void Flash(IntPtr window)
    {
        FLASHWINFO info = new FLASHWINFO();
        info.cbSize = Convert.ToUInt32(Marshal.SizeOf(typeof(FLASHWINFO)));
        info.hwnd = window;
        info.dwFlags = FlashAll;
        info.uCount = 2;
        info.dwTimeout = 0;
        FlashWindowEx(ref info);
    }

    private static Dictionary<string, object> ReadMessage()
    {
        Stream input = Console.OpenStandardInput();
        byte[] lengthBytes = ReadExact(input, 4);
        if (lengthBytes == null)
        {
            return null;
        }

        int length = BitConverter.ToInt32(lengthBytes, 0);
        if (length <= 0 || length > 1024 * 1024)
        {
            throw new InvalidDataException("Invalid native messaging payload length.");
        }

        byte[] payload = ReadExact(input, length);
        if (payload == null)
        {
            return null;
        }

        string json = Encoding.UTF8.GetString(payload);
        return Json.Deserialize<Dictionary<string, object>>(json);
    }

    private static byte[] ReadExact(Stream stream, int count)
    {
        byte[] buffer = new byte[count];
        int offset = 0;
        while (offset < count)
        {
            int read = stream.Read(buffer, offset, count - offset);
            if (read == 0)
            {
                if (offset == 0)
                {
                    return null;
                }
                throw new EndOfStreamException();
            }
            offset += read;
        }
        return buffer;
    }

    private static void SendState(string status, string detail)
    {
        Dictionary<string, object> response = new Dictionary<string, object>();
        response["type"] = "session_state";
        response["active"] = sessionActive;
        response["nativeConnected"] = true;
        response["status"] = status;
        if (!String.IsNullOrEmpty(detail))
        {
            response["detail"] = detail;
        }

        byte[] payload = Encoding.UTF8.GetBytes(Json.Serialize(response));
        byte[] length = BitConverter.GetBytes(payload.Length);

        lock (WriteLock)
        {
            try
            {
                Stream output = Console.OpenStandardOutput();
                output.Write(length, 0, length.Length);
                output.Write(payload, 0, payload.Length);
                output.Flush();
            }
            catch
            {
                // Chrome may have already closed the pipe.
            }
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FLASHWINFO
    {
        public uint cbSize;
        public IntPtr hwnd;
        public uint dwFlags;
        public uint uCount;
        public uint dwTimeout;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetForegroundWindow(IntPtr window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(
        IntPtr window,
        IntPtr insertAfter,
        int x,
        int y,
        int width,
        int height,
        uint flags);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsWindow(IntPtr window);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool FlashWindowEx(ref FLASHWINFO info);
}
