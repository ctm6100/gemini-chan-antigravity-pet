import { hitsInteractiveRegion, windowHitShape } from './hit-test.mjs';

export function cursorNearBounds(cursor, bounds, padding = 64) {
  if (!cursor || !bounds) return false;
  return cursor.x >= bounds.x - padding &&
    cursor.x <= bounds.x + bounds.width + padding &&
    cursor.y >= bounds.y - padding &&
    cursor.y <= bounds.y + bounds.height + padding;
}

export function nextInputPollInterval({ feather = false, needsCursor = false, cursorNear = false, suspended = false } = {}) {
  if (suspended) return 0;
  if (feather) return 15;
  if (!needsCursor) return 250;
  return cursorNear ? 15 : 180;
}

export function createOverlayInput(window, inputShape) {
  let bounds;
  let zoom = 1;
  let density = 1;
  let regions = [];
  let activeDrag = false;
  let lastShape;
  let selectedXid;
  let nativeApplied = false;
  let ignored;

  function syncShape() {
    if (!inputShape?.available || window.isDestroyed()) return false;
    const handle = window.getNativeWindowHandle();
    const xid = handle.length >= 4 ? handle.readUInt32LE(0) : 0;
    if (selectedXid !== undefined && selectedXid !== xid) {
      inputShape.forgetWindow(selectedXid);
      selectedXid = undefined;
    }
    const scale = zoom * density;
    if (lastShape?.regions === regions && lastShape.scale === scale &&
        lastShape.activeDrag === activeDrag && lastShape.xid === xid) return true;
    const shape = activeDrag ? null : windowHitShape(regions, scale);
    if (!inputShape.setRectangles(xid, shape)) return false;
    selectedXid = xid;
    lastShape = { regions, scale, activeDrag, xid };
    nativeApplied = true;
    return true;
  }

  function poll(cursor) {
    if (window.isDestroyed() || syncShape()) return;
    const ignore = !activeDrag && (!cursor || !bounds || !hitsInteractiveRegion(cursor, bounds, zoom, regions));
    if (nativeApplied) {
      // Electron may already consider the window interactive. Toggle once
      // so its X11 input shape replaces the shape from the failed connection.
      if (!ignore) window.setIgnoreMouseEvents(true);
      nativeApplied = false;
      lastShape = undefined;
      ignored = undefined;
    }
    if (ignored === ignore) return;
    window.setIgnoreMouseEvents(ignore);
    ignored = ignore;
  }

  return {
    get nativeShapeActive() { return Boolean(inputShape?.available && lastShape); },
    isCursorNear(cursor, padding = 64) {
      return activeDrag || cursorNearBounds(cursor, bounds, padding);
    },
    dispose() {
      if (selectedXid !== undefined) inputShape.forgetWindow(selectedXid);
      selectedXid = lastShape = undefined;
    },
    invalidate() {
      lastShape = undefined;
      ignored = undefined;
    },
    poll,
    place(position, scale, scaleFactor) {
      bounds = position;
      zoom = scale;
      density = scaleFactor;
    },
    setRegions(next) {
      regions = next;
    },
    capture(active) {
      activeDrag = active;
    }
  };
}

// The tray can own the popup without focusing the taskbar-hidden overlay.
export function popupOverlayMenu(menu, window, onClose, platform = process.platform, {
  tray, position, showTaskbarIcon = () => true
} = {}) {
  const skipTaskbar = platform === 'win32' && !showTaskbarIcon();
  const focusOverlay = platform === 'win32' && !skipTaskbar;
  function close() {
    if (focusOverlay && !window.isDestroyed()) {
      window.setFocusable(false);
      // On Windows, setFocusable(false) also hides the taskbar icon.
      if (showTaskbarIcon()) window.setSkipTaskbar(false);
    }
    onClose();
  }
  try {
    if (skipTaskbar && tray) {
      tray.popUpContextMenu(menu, position);
      close();
      return;
    }
    if (focusOverlay) {
      window.setFocusable(true);
      window.focus();
    }
    menu.popup({ window, callback: close });
  } catch (error) {
    close();
    throw error;
  }
}
