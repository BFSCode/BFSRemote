namespace BFSRemote.Host.Audio;

public record VolumeState(int Volume, bool Muted);

/// <summary>
/// Platform-specific system volume controller.
/// </summary>
public interface IVolumeController
{
    VolumeState Get();
    VolumeState Set(int volume);
    VolumeState ToggleMute();
}
