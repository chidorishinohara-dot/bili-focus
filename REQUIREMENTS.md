# Product Requirements

## Goal

Create a focused Bilibili viewing experience that removes recommendation loops while preserving the original video playback session.

## Version 1

- Accept a Bilibili video URL from the extension start page.
- Keep the original Bilibili player and login session.
- Show only playback, a custom speed field, progress, and episode/part navigation.
- Hide recommendations, comments, danmaku entry points, search, engagement actions, and end-screen recommendations.
- Disable automatic continuation after playback ends.
- Require a deliberate manual action to end the focus session.
- Provide a three-second Escape emergency exit.
- Optionally use a Windows native helper for topmost and refocus behavior.

## Safety

- Never block Task Manager, secure desktop, or recovery shortcuts.
- Restore topmost state when the session ends or native messaging disconnects.
- Always show an exit control and a link to the original video page.

