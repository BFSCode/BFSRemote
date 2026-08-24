import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  GestureResponderEvent,
  PanResponder,
  PanResponderGestureState,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useConnection } from "../ConnectionContext";
import { theme } from "../theme";
import { KeyboardPanel } from "../components/KeyboardPanel";

const MOVE_SENSITIVITY = 1.6;
const SCROLL_SENSITIVITY = 0.4;
const SEND_INTERVAL_MS = 30;
const TAP_MOVE_THRESHOLD = 8;
const DOUBLE_TAP_MS = 260;
const LONG_PRESS_MS = 220;
// Minimum horizontal distance (px) before triggering a workspace switch gesture.
// This prevents accidental switches when the user barely moves 3 fingers.
const WORKSPACE_TRIGGER_DX = 60;
const WORKSPACE_TRIGGER_DY = 60;
// After a switch fires, ignore further switches for this many ms.
const WORKSPACE_DEBOUNCE_MS = 600;

export const TrackpadScreen: React.FC = () => {
  const { client } = useConnection();
  const lastSent = useRef(0);
  const accum = useRef({ dx: 0, dy: 0 });
  const moved = useRef(false);
  const twoFinger = useRef(false);
  const threeFinger = useRef(false);
  const fourFinger = useRef(false);
  const prev = useRef({ dx: 0, dy: 0 });
  const dragActive = useRef(false);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const singleTapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSingleTap = useRef(false);
  // Workspace switch debounce: accumulated X for three-finger, and last fire time.
  const workspaceAccumX = useRef(0);
  const workspaceAccumY = useRef(0);
  const workspaceLastFired = useRef(0);
  // Track if at any point during this gesture two or more fingers were detected.
  // Used to prevent accidental left-click when fingers lift at different times.
  const hadMultiFinger = useRef(false);

  const [showKeyboard, setShowKeyboard] = useState(false);

  // Hide status bar to enter immersive mode — this helps suppress some system
  // gesture interceptors on Android (e.g. screenshot gestures on certain OEMs).
  useEffect(() => {
    StatusBar.setHidden(true, "fade");
    return () => {
      StatusBar.setHidden(false, "fade");
    };
  }, []);

  const flush = (scroll: boolean, workspace: boolean) => {
    if (!client) return;
    const { dx, dy } = accum.current;
    if (dx === 0 && dy === 0) return;
    accum.current = { dx: 0, dy: 0 };
    if (scroll) {
      client
        .mouseScroll(Math.round(dx * SCROLL_SENSITIVITY), Math.round(dy * SCROLL_SENSITIVITY))
        .catch(() => {});
    } else if (workspace) {
      // Workspace switching handled by threshold logic, not accumulated flush.
    } else {
      client
        .mouseMove(Math.round(dx * MOVE_SENSITIVITY), Math.round(dy * MOVE_SENSITIVITY))
        .catch(() => {});
    }
  };

  const clearPressTimer = () => {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  const clearSingleTapTimer = () => {
    if (singleTapTimer.current) {
      clearTimeout(singleTapTimer.current);
      singleTapTimer.current = null;
    }
  };

  const releaseDrag = () => {
    if (!dragActive.current) return;
    dragActive.current = false;
    client?.mouseButton("left", false).catch(() => {});
  };

  const schedulePress = () => {
    clearPressTimer();
    pressTimer.current = setTimeout(() => {
      if (
        !client ||
        moved.current ||
        twoFinger.current ||
        threeFinger.current ||
        fourFinger.current ||
        dragActive.current ||
        hadMultiFinger.current
      ) {
        return;
      }

      dragActive.current = true;
      client.mouseButton("left", true).catch(() => {
        dragActive.current = false;
      });
    }, LONG_PRESS_MS);
  };

  const scheduleSingleTap = () => {
    clearSingleTapTimer();
    pendingSingleTap.current = true;
    singleTapTimer.current = setTimeout(() => {
      if (!pendingSingleTap.current) return;
      pendingSingleTap.current = false;
      // Only fire left click if NO multi-finger was ever detected in this gesture
      if (!hadMultiFinger.current) {
        client?.mouseClick("left").catch(() => {});
      }
    }, DOUBLE_TAP_MS);
  };

  useEffect(() => {
    return () => {
      clearPressTimer();
      clearSingleTapTimer();
      releaseDrag();
    };
  }, [client]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e: GestureResponderEvent) => {
          const touchCount = e.nativeEvent.touches.length;
          moved.current = false;
          twoFinger.current = touchCount >= 2;
          threeFinger.current = touchCount >= 3;
          fourFinger.current = touchCount >= 4;
          hadMultiFinger.current = touchCount >= 2;
          accum.current = { dx: 0, dy: 0 };
          prev.current = { dx: 0, dy: 0 };
          workspaceAccumX.current = 0;
          workspaceAccumY.current = 0;
          if (!twoFinger.current) {
            schedulePress();
          } else {
            clearPressTimer();
          }
        },
        onPanResponderMove: (
          e: GestureResponderEvent,
          gesture: PanResponderGestureState
        ) => {
          const touchCount = e.nativeEvent.touches.length;
          const isTwoFinger = touchCount >= 2;
          const isThreeFinger = touchCount >= 3;
          const isFourFinger = touchCount >= 4;

          // Track if we ever had multi-finger in this gesture
          if (isTwoFinger) hadMultiFinger.current = true;

          if (isTwoFinger !== twoFinger.current) {
            twoFinger.current = isTwoFinger;
            accum.current = { dx: 0, dy: 0 };
            prev.current = { dx: gesture.dx, dy: gesture.dy };
            clearPressTimer();
            if (isTwoFinger) {
              releaseDrag();
            }
            return;
          }
          if (isThreeFinger !== threeFinger.current) {
            threeFinger.current = isThreeFinger;
            accum.current = { dx: 0, dy: 0 };
            prev.current = { dx: gesture.dx, dy: gesture.dy };
            workspaceAccumX.current = 0;
            workspaceAccumY.current = 0;
            clearPressTimer();
            if (isThreeFinger) {
              releaseDrag();
            }
            return;
          }
          if (isFourFinger !== fourFinger.current) {
            fourFinger.current = isFourFinger;
            accum.current = { dx: 0, dy: 0 };
            prev.current = { dx: gesture.dx, dy: gesture.dy };
            clearPressTimer();
            if (isFourFinger) {
              releaseDrag();
            }
            return;
          }

          if (
            Math.abs(gesture.dx) > TAP_MOVE_THRESHOLD ||
            Math.abs(gesture.dy) > TAP_MOVE_THRESHOLD
          ) {
            moved.current = true;
            if (!dragActive.current) {
              clearPressTimer();
            }
          }

          const deltaDx = gesture.dx - prev.current.dx;
          const deltaDy = gesture.dy - prev.current.dy;
          accum.current.dx += deltaDx;
          accum.current.dy += deltaDy;
          prev.current = { dx: gesture.dx, dy: gesture.dy };

          // Three-finger workspace gestures:
          // horizontal = switch desktop, vertical = Mission Control/App Expose.
          if (threeFinger.current && !dragActive.current) {
            workspaceAccumX.current += deltaDx;
            workspaceAccumY.current += deltaDy;
            const now = Date.now();
            const absX = Math.abs(workspaceAccumX.current);
            const absY = Math.abs(workspaceAccumY.current);
            if (now - workspaceLastFired.current >= WORKSPACE_DEBOUNCE_MS) {
              if (absX >= WORKSPACE_TRIGGER_DX && absX >= absY) {
                const direction = workspaceAccumX.current < 0 ? -1 : 1;
                workspaceAccumX.current = 0;
                workspaceAccumY.current = 0;
                workspaceLastFired.current = now;
                // dx: negative = left workspace, positive = right workspace
                client?.mouseWorkspaceSwitch(direction * 100, 0).catch(() => {});
              } else if (absY >= WORKSPACE_TRIGGER_DY && absY > absX) {
                const direction = workspaceAccumY.current < 0 ? -1 : 1;
                workspaceAccumX.current = 0;
                workspaceAccumY.current = 0;
                workspaceLastFired.current = now;
                // dy: negative = Mission Control, positive = App Expose / reverse gesture.
                client?.mouseWorkspaceSwitch(0, direction * 100).catch(() => {});
              }
            } else if (absX >= WORKSPACE_TRIGGER_DX || absY >= WORKSPACE_TRIGGER_DY) {
              workspaceAccumX.current = 0;
              workspaceAccumY.current = 0;
            }
            // Don't also flush as normal move
            return;
          }

          // Four-finger: standby, no action
          if (fourFinger.current) {
            return;
          }

          const now = Date.now();
          if (now - lastSent.current >= SEND_INTERVAL_MS) {
            lastSent.current = now;
            flush(twoFinger.current && !dragActive.current, false);
          }
        },
        onPanResponderRelease: () => {
          clearPressTimer();
          // Final flush for scroll only (workspace is handled via threshold, not accumulated)
          if (twoFinger.current && !dragActive.current) {
            flush(true, false);
          } else if (!threeFinger.current && !fourFinger.current) {
            flush(false, false);
          }

          const wasTwoFinger = twoFinger.current;
          const wasThreeFinger = threeFinger.current;
          const wasMoved = moved.current;
          const wasDrag = dragActive.current;
          const wasMultiFinger = hadMultiFinger.current;

          prev.current = { dx: 0, dy: 0 };
          accum.current = { dx: 0, dy: 0 };
          moved.current = false;
          twoFinger.current = false;
          threeFinger.current = false;
          fourFinger.current = false;
          workspaceAccumX.current = 0;
          workspaceAccumY.current = 0;
          hadMultiFinger.current = false;

          if (wasDrag) {
            releaseDrag();
            return;
          }

          // Three-finger tap: no action (workspace handled on move)
          if (wasThreeFinger) {
            clearSingleTapTimer();
            pendingSingleTap.current = false;
            return;
          }

          if (!wasMoved) {
            // Two-finger tap → right click
            if (wasTwoFinger || wasMultiFinger) {
              clearSingleTapTimer();
              pendingSingleTap.current = false;
              // Only fire right click if exactly a two-finger tap (no three/four)
              if (wasTwoFinger && !threeFinger.current) {
                client?.mouseClick("right").catch(() => {});
              }
              return;
            }

            // Single-finger tap (double-tap detection)
            if (pendingSingleTap.current) {
              clearSingleTapTimer();
              pendingSingleTap.current = false;
              client?.mouseClick("left", true).catch(() => {});
              return;
            }

            scheduleSingleTap();
          }
        },
        onPanResponderTerminate: () => {
          clearPressTimer();
          clearSingleTapTimer();
          pendingSingleTap.current = false;
          prev.current = { dx: 0, dy: 0 };
          accum.current = { dx: 0, dy: 0 };
          moved.current = false;
          twoFinger.current = false;
          threeFinger.current = false;
          fourFinger.current = false;
          hadMultiFinger.current = false;
          workspaceAccumX.current = 0;
          workspaceAccumY.current = 0;
          releaseDrag();
        },
      }),
    [client]
  );

  return (
    <View style={styles.container}>
      <View style={styles.pad} {...panResponder.panHandlers}>
        <Text style={styles.padLabel}>TRACKPAD</Text>
        <Text style={styles.padHint}>
          1 dedo: mover • 2 dedos: scroll/clique direito{"\n"}
          3 dedos: desktops / Mission Control
        </Text>
      </View>

      {/* Keyboard toggle button */}
      <Pressable
        style={[styles.keyboardToggle, showKeyboard && styles.keyboardToggleActive]}
        onPress={() => setShowKeyboard((v) => !v)}
      >
        <Text style={[styles.keyboardToggleText, showKeyboard && styles.keyboardToggleTextActive]}>
          {showKeyboard ? "▼  Fechar Teclado" : "⌨  Abrir Teclado"}
        </Text>
      </Pressable>

      {showKeyboard && <KeyboardPanel client={client} />}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg, padding: 16, gap: 12 },
  pad: {
    flex: 1,
    backgroundColor: theme.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  padLabel: {
    color: theme.border,
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: 4,
  },
  padHint: {
    color: theme.textDim,
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },
  keyboardToggle: {
    backgroundColor: theme.surface,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.border,
  },
  keyboardToggleActive: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
  },
  keyboardToggleText: {
    color: theme.text,
    fontSize: 15,
    fontWeight: "700",
  },
  keyboardToggleTextActive: {
    color: "#fff",
  },
});
