using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace BFSRemote.Host.Audio;

/// <summary>
/// Windows volume controller backed by the Core Audio
/// IMMDeviceEnumerator / IAudioEndpointVolume COM interfaces.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class WindowsVolumeController : IVolumeController
{
    public VolumeState Get()
    {
        IAudioEndpointVolume endpoint = GetEndpoint();
        try
        {
            endpoint.GetMasterVolumeLevelScalar(out float level);
            endpoint.GetMute(out bool mute);
            return new VolumeState((int)Math.Round(level * 100), mute);
        }
        finally
        {
            Marshal.ReleaseComObject(endpoint);
        }
    }

    public VolumeState Set(int volume)
    {
        IAudioEndpointVolume endpoint = GetEndpoint();
        try
        {
            float scalar = Math.Clamp(volume, 0, 100) / 100f;
            Guid empty = Guid.Empty;
            endpoint.SetMasterVolumeLevelScalar(scalar, ref empty);
            endpoint.GetMute(out bool mute);
            return new VolumeState(Math.Clamp(volume, 0, 100), mute);
        }
        finally
        {
            Marshal.ReleaseComObject(endpoint);
        }
    }

    public VolumeState ToggleMute()
    {
        IAudioEndpointVolume endpoint = GetEndpoint();
        try
        {
            endpoint.GetMute(out bool mute);
            Guid empty = Guid.Empty;
            endpoint.SetMute(!mute, ref empty);
            endpoint.GetMasterVolumeLevelScalar(out float level);
            return new VolumeState((int)Math.Round(level * 100), !mute);
        }
        finally
        {
            Marshal.ReleaseComObject(endpoint);
        }
    }

    private static IAudioEndpointVolume GetEndpoint()
    {
        var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumerator();
        try
        {
            enumerator.GetDefaultAudioEndpoint(EDataFlow.eRender, ERole.eMultimedia, out IMMDevice device);
            try
            {
                Guid iid = typeof(IAudioEndpointVolume).GUID;
                device.Activate(ref iid, 0, IntPtr.Zero, out object obj);
                return (IAudioEndpointVolume)obj;
            }
            finally
            {
                Marshal.ReleaseComObject(device);
            }
        }
        finally
        {
            Marshal.ReleaseComObject(enumerator);
        }
    }

    private enum EDataFlow { eRender, eCapture, eAll }

    private enum ERole { eConsole, eMultimedia, eCommunications }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    private class MMDeviceEnumerator
    {
    }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"),
     InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDeviceEnumerator
    {
        int NotImpl1();
        [PreserveSig]
        int GetDefaultAudioEndpoint(EDataFlow dataFlow, ERole role, out IMMDevice ppDevice);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"),
     InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDevice
    {
        [PreserveSig]
        int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams,
            [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"),
     InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioEndpointVolume
    {
        int NotImpl1();
        int NotImpl2();
        [PreserveSig]
        int GetChannelCount(out int channelCount);
        [PreserveSig]
        int SetMasterVolumeLevel(float levelDB, ref Guid eventContext);
        [PreserveSig]
        int SetMasterVolumeLevelScalar(float level, ref Guid eventContext);
        [PreserveSig]
        int GetMasterVolumeLevel(out float levelDB);
        [PreserveSig]
        int GetMasterVolumeLevelScalar(out float level);
        [PreserveSig]
        int SetChannelVolumeLevel(uint channel, float levelDB, ref Guid eventContext);
        [PreserveSig]
        int SetChannelVolumeLevelScalar(uint channel, float level, ref Guid eventContext);
        [PreserveSig]
        int GetChannelVolumeLevel(uint channel, out float levelDB);
        [PreserveSig]
        int GetChannelVolumeLevelScalar(uint channel, out float level);
        [PreserveSig]
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid eventContext);
        [PreserveSig]
        int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
}
