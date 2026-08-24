namespace BFSRemote.Host.Input;

public enum MouseButton
{
    Left,
    Right,
    Middle
}

/// <summary>
/// Platform-specific input controller: mouse movement, clicks, scrolling
/// and keyboard input.
/// </summary>
public interface IInputController
{
    void MoveBy(int dx, int dy);
    void Click(MouseButton button, bool doubleClick);
    void SetButtonState(MouseButton button, bool isDown);
    void Scroll(int dx, int dy);
    void TypeText(string text);
    void KeyTap(string key, IReadOnlyList<string> modifiers);
    void SwitchWorkspace(int dx, int dy);
}
