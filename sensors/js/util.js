// tiny helpers for building realistic `ros2 topic echo` text
export const hdr = (ctx, frame) =>
  `header:\n  stamp:\n    sec: ${1765000000 + Math.floor(ctx.t)}\n    nanosec: ${String(Math.floor((ctx.t % 1) * 1e9)).padStart(9, '0')}\n  frame_id: ${frame}`;
export const isPin = v => Number.isInteger(v) && v >= 0 && v <= 21;
export const wrap = body => `control_server:\n  ros__parameters:\n${body.split('\n').map(l => l ? '    ' + l : l).join('\n')}\n`;
