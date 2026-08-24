using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace BFSRemote.Host.Input;

/// <summary>
/// Windows input controller backed by user32 SendInput.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class WindowsInputController : IInputController
{
    private const uint INPUT_MOUSE = 0;
    private const uint INPUT_KEYBOARD = 1;

    private const uint MOUSEEVENTF_MOVE = 0x0001;
    private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    private const uint MOUSEEVENTF_LEFTUP = 0x0004;
    private const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    private const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    private const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    private const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    private const uint MOUSEEVENTF_WHEEL = 0x0800;
    private const uint MOUSEEVENTF_HWHEEL = 0x1000;

    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const uint KEYEVENTF_UNICODE = 0x0004;

    private const int WHEEL_DELTA = 120;

    [StructLayout(LayoutKind.Sequential)]
    private struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT
    {
        public uint type;
        public InputUnion u;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    private static void Send(params INPUT[] inputs) =>
        SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<INPUT>());

    public void MoveBy(int dx, int dy)
    {
        Send(new INPUT
        {
            type = INPUT_MOUSE,
            u = new InputUnion { mi = new MOUSEINPUT { dx = dx, dy = dy, dwFlags = MOUSEEVENTF_MOVE } },
        });
    }

    public void Click(MouseButton button, bool doubleClick)
    {
        (uint down, uint up) = MouseFlagsFor(button);

        int clicks = doubleClick ? 2 : 1;
        for (int i = 0; i < clicks; i++)
        {
            Send(MouseFlag(down), MouseFlag(up));
        }
    }

    public void SetButtonState(MouseButton button, bool isDown)
    {
        (uint down, uint up) = MouseFlagsFor(button);
        Send(MouseFlag(isDown ? down : up));
    }

    public void Scroll(int dx, int dy)
    {
        if (dy != 0)
        {
            Send(new INPUT
            {
                type = INPUT_MOUSE,
                u = new InputUnion
                {
                    mi = new MOUSEINPUT
                    {
                        mouseData = unchecked((uint)(dy * WHEEL_DELTA / 10)),
                        dwFlags = MOUSEEVENTF_WHEEL,
                    },
                },
            });
        }
        if (dx != 0)
        {
            Send(new INPUT
            {
                type = INPUT_MOUSE,
                u = new InputUnion
                {
                    mi = new MOUSEINPUT
                    {
                        mouseData = unchecked((uint)(dx * WHEEL_DELTA / 10)),
                        dwFlags = MOUSEEVENTF_HWHEEL,
                    },
                },
            });
        }
    }

    public void SwitchWorkspace(int dx, int dy)
    {
        if (dx < 0)
        {
            KeyTap("left", new[] { "ctrl", "win" });
        }
        else if (dx > 0)
        {
            KeyTap("right", new[] { "ctrl", "win" });
        }
        else if (dy < 0)
        {
            KeyTap("tab", new[] { "win" });
        }
        else if (dy > 0)
        {
            KeyTap("d", new[] { "win" });
        }
    }

    public void TypeText(string text)
    {
        foreach (char c in text)
        {
            Send(UnicodeKey(c, false), UnicodeKey(c, true));
        }
    }

    public void KeyTap(string key, IReadOnlyList<string> modifiers)
    {
        if (!WinKeyMap.TryGetValue(key, out ushort vk)) return;

        var mods = new List<ushort>();
        foreach (string m in modifiers)
        {
            ushort? mvk = m.ToLowerInvariant() switch
            {
                "shift" => (ushort)0x10,
                "ctrl" or "control" => (ushort)0x11,
                "alt" or "option" => (ushort)0x12,
                "win" or "cmd" or "command" or "meta" => (ushort)0x5B,
                _ => null,
            };
            if (mvk is ushort v) mods.Add(v);
        }

        var seq = new List<INPUT>();
        foreach (ushort m in mods) seq.Add(VkKey(m, false));
        seq.Add(VkKey(vk, false));
        seq.Add(VkKey(vk, true));
        for (int i = mods.Count - 1; i >= 0; i--) seq.Add(VkKey(mods[i], true));
        Send(seq.ToArray());
    }

    private static INPUT MouseFlag(uint flag) => new()
    {
        type = INPUT_MOUSE,
        u = new InputUnion { mi = new MOUSEINPUT { dwFlags = flag } },
    };

    private static (uint Down, uint Up) MouseFlagsFor(MouseButton button) =>
        button switch
        {
            MouseButton.Right => (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP),
            MouseButton.Middle => (MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP),
            _ => (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP),
        };

    private static INPUT UnicodeKey(char c, bool up) => new()
    {
        type = INPUT_KEYBOARD,
        u = new InputUnion
        {
            ki = new KEYBDINPUT
            {
                wScan = c,
                dwFlags = KEYEVENTF_UNICODE | (up ? KEYEVENTF_KEYUP : 0),
            },
        },
    };

    private static INPUT VkKey(ushort vk, bool up) => new()
    {
        type = INPUT_KEYBOARD,
        u = new InputUnion
        {
            ki = new KEYBDINPUT { wVk = vk, dwFlags = up ? KEYEVENTF_KEYUP : 0 },
        },
    };

    private static readonly Dictionary<string, ushort> WinKeyMap = new(StringComparer.OrdinalIgnoreCase)
    {
        ["enter"] = 0x0D,
        ["return"] = 0x0D,
        ["tab"] = 0x09,
        ["space"] = 0x20,
        ["backspace"] = 0x08,
        ["delete"] = 0x2E,
        ["escape"] = 0x1B,
        ["esc"] = 0x1B,
        ["win"] = 0x5B,
        ["leftwin"] = 0x5B,
        ["rightwin"] = 0x5C,
        ["left"] = 0x25,
        ["up"] = 0x26,
        ["right"] = 0x27,
        ["down"] = 0x28,
        ["home"] = 0x24,
        ["end"] = 0x23,
        ["pageup"] = 0x21,
        ["pagedown"] = 0x22,
        // Function keys
        ["f1"] = 0x70, ["f2"] = 0x71, ["f3"] = 0x72, ["f4"] = 0x73,
        ["f5"] = 0x74, ["f6"] = 0x75, ["f7"] = 0x76, ["f8"] = 0x77,
        ["f9"] = 0x78, ["f10"] = 0x79, ["f11"] = 0x7A, ["f12"] = 0x7B,
        // Letters (for shortcuts like Ctrl+C, Ctrl+V, etc.)
        ["a"] = 0x41, ["b"] = 0x42, ["c"] = 0x43, ["d"] = 0x44,
        ["e"] = 0x45, ["f"] = 0x46, ["g"] = 0x47, ["h"] = 0x48,
        ["i"] = 0x49, ["j"] = 0x4A, ["k"] = 0x4B, ["l"] = 0x4C,
        ["m"] = 0x4D, ["n"] = 0x4E, ["o"] = 0x4F, ["p"] = 0x50,
        ["q"] = 0x51, ["r"] = 0x52, ["s"] = 0x53, ["t"] = 0x54,
        ["u"] = 0x55, ["v"] = 0x56, ["w"] = 0x57, ["x"] = 0x58,
        ["y"] = 0x59, ["z"] = 0x5A,
    };
}
