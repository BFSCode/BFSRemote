using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace BFSRemote.Host.Input;

/// <summary>
/// macOS input controller backed by the CoreGraphics event APIs.
/// </summary>
[SupportedOSPlatform("macos")]
public sealed class MacInputController : IInputController
{
    private const string CoreGraphics =
        "/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices";

    // Event types
    private const uint kCGEventMouseMoved = 5;
    private const uint kCGEventLeftMouseDown = 1;
    private const uint kCGEventLeftMouseUp = 2;
    private const uint kCGEventRightMouseDown = 3;
    private const uint kCGEventRightMouseUp = 4;
    private const uint kCGEventOtherMouseDown = 25;
    private const uint kCGEventOtherMouseUp = 26;
    private const uint kCGEventScrollWheel = 22;
    private const uint kCGEventKeyDown = 10;
    private const uint kCGEventKeyUp = 11;

    private const uint kCGMouseButtonLeft = 0;
    private const uint kCGMouseButtonRight = 1;
    private const uint kCGMouseButtonCenter = 2;

    private const uint kCGHIDEventTap = 0;
    private const int kCGScrollEventUnitPixel = 0;

    // Mouse-event field for click count.
    private const int kCGMouseEventClickState = 1;

    // Key modifier flags
    private const ulong kCGEventFlagMaskShift = 0x00020000;
    private const ulong kCGEventFlagMaskControl = 0x00040000;
    private const ulong kCGEventFlagMaskAlternate = 0x00080000;
    private const ulong kCGEventFlagMaskCommand = 0x00100000;

    [StructLayout(LayoutKind.Sequential)]
    private struct CGPoint
    {
        public double X;
        public double Y;
    }

    [DllImport(CoreGraphics)]
    private static extern IntPtr CGEventCreate(IntPtr source);

    [DllImport(CoreGraphics)]
    private static extern CGPoint CGEventGetLocation(IntPtr @event);

    [DllImport(CoreGraphics)]
    private static extern IntPtr CGEventCreateMouseEvent(
        IntPtr source,
        uint mouseType,
        CGPoint mouseCursorPosition,
        uint mouseButton);

    [DllImport(CoreGraphics)]
    private static extern IntPtr CGEventCreateScrollWheelEvent(
        IntPtr source,
        int units,
        uint wheelCount,
        int wheel1,
        int wheel2);

    [DllImport(CoreGraphics)]
    private static extern IntPtr CGEventCreateKeyboardEvent(
        IntPtr source,
        ushort virtualKey,
        bool keyDown);

    [DllImport(CoreGraphics)]
    private static extern void CGEventSetFlags(IntPtr @event, ulong flags);

    [DllImport(CoreGraphics)]
    private static extern void CGEventSetIntegerValueField(IntPtr @event, int field, long value);

    [DllImport(CoreGraphics)]
    private static extern void CGEventKeyboardSetUnicodeString(
        IntPtr @event,
        ulong length,
        [MarshalAs(UnmanagedType.LPWStr)] string str);

    [DllImport(CoreGraphics)]
    private static extern void CGEventPost(uint tap, IntPtr @event);

    private const string CoreFoundation =
        "/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation";

    [DllImport(CoreFoundation, EntryPoint = "CFRelease")]
    private static extern void CFRelease(IntPtr cf);

    [DllImport(CoreGraphics)]
    private static extern bool AXIsProcessTrusted();

    public MacInputController()
    {
        try
        {
            if (!AXIsProcessTrusted())
            {
                Console.ForegroundColor = ConsoleColor.Yellow;
                Console.WriteLine("\n*******************************************************************************");
                Console.WriteLine("AVISO: O BFS Remote não possui permissões de Acessibilidade no macOS!");
                Console.WriteLine("O macOS irá bloquear qualquer tentativa de simular cliques ou mover o mouse.");
                Console.WriteLine();
                Console.WriteLine("Para conceder a permissão:");
                Console.WriteLine("1. Vá em Ajustes do Sistema > Privacidade e Segurança > Acessibilidade.");
                Console.WriteLine("2. Se 'BFSRemote.Host' estiver na lista, ative-o ou remova-o com '-' e adicione");
                Console.WriteLine("   o executável atual novamente:");
                Console.WriteLine($"   /Volumes/External/BFSCode/BFSRemote/dist/agent/osx-arm64/BFSRemote.Host");
                Console.WriteLine("*******************************************************************************\n");
                Console.ResetColor();
            }
        }
        catch
        {
            // Fallback for non-UI environments or platform P/Invoke failures
        }
    }

    private static CGPoint CurrentLocation()
    {
        IntPtr ev = CGEventCreate(IntPtr.Zero);
        try
        {
            return CGEventGetLocation(ev);
        }
        finally
        {
            if (ev != IntPtr.Zero) CFRelease(ev);
        }
    }

    public void MoveBy(int dx, int dy)
    {
        CGPoint pos = CurrentLocation();
        var target = new CGPoint { X = pos.X + dx, Y = pos.Y + dy };
        PostMouse(kCGEventMouseMoved, target, kCGMouseButtonLeft, 0);
    }

    public void Click(MouseButton button, bool doubleClick)
    {
        CGPoint pos = CurrentLocation();
        (uint down, uint up, uint cgButton) = MouseEventsFor(button);

        int clicks = doubleClick ? 2 : 1;
        for (int i = 1; i <= clicks; i++)
        {
            PostMouse(down, pos, cgButton, i);
            PostMouse(up, pos, cgButton, i);
        }
    }

    public void SetButtonState(MouseButton button, bool isDown)
    {
        CGPoint pos = CurrentLocation();
        (uint down, uint up, uint cgButton) = MouseEventsFor(button);
        PostMouse(isDown ? down : up, pos, cgButton, 0);
    }

    public void Scroll(int dx, int dy)
    {
        // Positive dy should scroll content up on macOS natural scrolling.
        IntPtr ev = CGEventCreateScrollWheelEvent(IntPtr.Zero, kCGScrollEventUnitPixel, 2, -dy, -dx);
        if (ev == IntPtr.Zero) return;
        try
        {
            CGEventPost(kCGHIDEventTap, ev);
        }
        finally
        {
            CFRelease(ev);
        }
    }

    public void SwitchWorkspace(int dx, int dy)
    {
        string? key = null;
        if (dx < 0) key = "left";
        else if (dx > 0) key = "right";
        else if (dy < 0) key = "up";
        else if (dy > 0) key = "down";

        if (key != null)
        {
            KeyTap(key, new[] { "control" });
        }
    }

    public void TypeText(string text)
    {
        foreach (char c in text)
        {
            IntPtr down = CGEventCreateKeyboardEvent(IntPtr.Zero, 0, true);
            IntPtr up = CGEventCreateKeyboardEvent(IntPtr.Zero, 0, false);
            try
            {
                string s = c.ToString();
                CGEventKeyboardSetUnicodeString(down, (ulong)s.Length, s);
                CGEventKeyboardSetUnicodeString(up, (ulong)s.Length, s);
                CGEventPost(kCGHIDEventTap, down);
                CGEventPost(kCGHIDEventTap, up);
            }
            finally
            {
                if (down != IntPtr.Zero) CFRelease(down);
                if (up != IntPtr.Zero) CFRelease(up);
            }
        }
    }

    public void KeyTap(string key, IReadOnlyList<string> modifiers)
    {
        if (!MacKeyMap.TryGetValue(key, out ushort vk)) return;
        ulong flags = 0;
        foreach (string m in modifiers)
        {
            flags |= m.ToLowerInvariant() switch
            {
                "shift" => kCGEventFlagMaskShift,
                "ctrl" or "control" => kCGEventFlagMaskControl,
                "alt" or "option" => kCGEventFlagMaskAlternate,
                "cmd" or "command" or "meta" or "win" => kCGEventFlagMaskCommand,
                _ => 0UL,
            };
        }

        IntPtr down = CGEventCreateKeyboardEvent(IntPtr.Zero, vk, true);
        IntPtr up = CGEventCreateKeyboardEvent(IntPtr.Zero, vk, false);
        try
        {
            if (flags != 0)
            {
                CGEventSetFlags(down, flags);
                CGEventSetFlags(up, flags);
            }
            CGEventPost(kCGHIDEventTap, down);
            CGEventPost(kCGHIDEventTap, up);
        }
        finally
        {
            if (down != IntPtr.Zero) CFRelease(down);
            if (up != IntPtr.Zero) CFRelease(up);
        }
    }

    private static void PostMouse(uint type, CGPoint pos, uint button, int clickState)
    {
        IntPtr ev = CGEventCreateMouseEvent(IntPtr.Zero, type, pos, button);
        if (ev == IntPtr.Zero) return;
        try
        {
            if (clickState > 0)
            {
                CGEventSetIntegerValueField(ev, kCGMouseEventClickState, clickState);
            }
            CGEventPost(kCGHIDEventTap, ev);
        }
        finally
        {
            CFRelease(ev);
        }
    }

    private static (uint Down, uint Up, uint CgButton) MouseEventsFor(MouseButton button) =>
        button switch
        {
            MouseButton.Right => (kCGEventRightMouseDown, kCGEventRightMouseUp, kCGMouseButtonRight),
            MouseButton.Middle => (kCGEventOtherMouseDown, kCGEventOtherMouseUp, kCGMouseButtonCenter),
            _ => (kCGEventLeftMouseDown, kCGEventLeftMouseUp, kCGMouseButtonLeft),
        };

    // Subset of macOS virtual key codes (kVK_*).
    private static readonly Dictionary<string, ushort> MacKeyMap = new(StringComparer.OrdinalIgnoreCase)
    {
        ["enter"] = 0x24,
        ["return"] = 0x24,
        ["tab"] = 0x30,
        ["space"] = 0x31,
        ["backspace"] = 0x33,
        ["delete"] = 0x33,
        ["escape"] = 0x35,
        ["esc"] = 0x35,
        ["left"] = 0x7B,
        ["right"] = 0x7C,
        ["down"] = 0x7D,
        ["up"] = 0x7E,
        ["home"] = 0x73,
        ["end"] = 0x77,
        ["pageup"] = 0x74,
        ["pagedown"] = 0x79,
        // Function keys
        ["f1"] = 0x7A,
        ["f2"] = 0x78,
        ["f3"] = 0x63,
        ["f4"] = 0x76,
        ["f5"] = 0x60,
        ["f6"] = 0x61,
        ["f7"] = 0x62,
        ["f8"] = 0x64,
        ["f9"] = 0x65,
        ["f10"] = 0x6D,
        ["f11"] = 0x67,
        ["f12"] = 0x6F,
        // Letters (for shortcuts like Cmd+C, Cmd+V, etc.)
        ["a"] = 0x00, ["b"] = 0x0B, ["c"] = 0x08, ["d"] = 0x02,
        ["e"] = 0x0E, ["f"] = 0x03, ["g"] = 0x05, ["h"] = 0x04,
        ["i"] = 0x22, ["j"] = 0x26, ["k"] = 0x28, ["l"] = 0x25,
        ["m"] = 0x2E, ["n"] = 0x2D, ["o"] = 0x1F, ["p"] = 0x23,
        ["q"] = 0x0C, ["r"] = 0x0F, ["s"] = 0x01, ["t"] = 0x11,
        ["u"] = 0x20, ["v"] = 0x09, ["w"] = 0x0D, ["x"] = 0x07,
        ["y"] = 0x10, ["z"] = 0x06,
    };
}
