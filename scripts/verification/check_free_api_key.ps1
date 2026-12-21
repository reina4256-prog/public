param(
    [switch]$FreeProjectConfirmed,
    [switch]$StoredSyntheticConsent,
    [ValidateSet('check-key', 'conversation-authenticated', 'background-create', 'background-status', 'cast-tts')][string]$Probe = 'check-key'
)
# Provider-only. Windows owns hidden input; the key goes only through a private child stdin pipe.
# No arguments, environment variables, clipboard access, files, or game renderer carry the key.
$ErrorActionPreference = 'Stop'
if (-not $FreeProjectConfirmed) {
    [Console]::Error.WriteLine('Confirm the FREE Default Gemini Project before running this check.')
    exit 2
}
if ($Probe.StartsWith('background-') -and -not $StoredSyntheticConsent) {
    [Console]::Error.WriteLine('The stored-background experiment requires explicit consent for synthetic text only.')
    exit 2
}
$secureKey = $null
$plainKey = $null
$keyPointer = [IntPtr]::Zero
$probeProcess = $null
$probeStarted = $false
$probeExit = 1
try {
    $secureKey = Read-Host -Prompt 'Paste the FREE-project API key (hidden), then Enter' -AsSecureString
    $keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
    $plainKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer)
    $nodePath = (Get-Command node -CommandType Application -ErrorAction Stop).Source
    $probeScript = Join-Path $PSScriptRoot 'free_api_probe.js'
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $nodePath
    if ($Probe -eq 'check-key') {
        $startInfo.Arguments = '"' + $probeScript + '" --check-key-stdin --free-project-confirmed'
        $processTimeout = 20000
    } elseif ($Probe -eq 'conversation-authenticated') {
        $startInfo.Arguments = '"' + $probeScript + '" --live-stdin conversation-authenticated --free-project-confirmed'
        $processTimeout = 65000
    } elseif ($Probe -eq 'cast-tts') {
        $probeScript = Join-Path $PSScriptRoot 'free_api_voice_probe.js'
        $startInfo.Arguments = '"' + $probeScript + '" --run-stdin --free-project-confirmed'
        $processTimeout = 330000
    } else {
        $probeScript = Join-Path $PSScriptRoot 'free_api_background_probe.js'
        $backgroundAction = if ($Probe -eq 'background-create') { '--create-stdin' } else { '--status-stdin' }
        $startInfo.Arguments = '"' + $probeScript + '" ' + $backgroundAction + ' --free-project-confirmed --stored-synthetic-consent'
        $processTimeout = 90000
    }
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardInput = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $probeProcess = New-Object System.Diagnostics.Process
    $probeProcess.StartInfo = $startInfo
    [void]$probeProcess.Start()
    $probeStarted = $true
    $outputTask = $probeProcess.StandardOutput.ReadToEndAsync()
    $errorTask = $probeProcess.StandardError.ReadToEndAsync()
    $probeProcess.StandardInput.Write($plainKey)
    $probeProcess.StandardInput.Close()
    $plainKey = $null
    if (-not $probeProcess.WaitForExit($processTimeout)) {
        $probeProcess.Kill()
        $probeProcess.WaitForExit()
        throw 'key_check_timeout'
    }
    # The child outputs only the tool's fixed diagnostic fields, never the supplied key.
    [Console]::Out.Write($outputTask.GetAwaiter().GetResult())
    [Console]::Error.Write($errorTask.GetAwaiter().GetResult())
    $probeExit = $probeProcess.ExitCode
} catch {
    [Console]::Error.WriteLine('Secure key check stopped. No automatic retry; do not paste the key into chat.')
} finally {
    $plainKey = $null
    if ($keyPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer) }
    if ($null -ne $secureKey) { $secureKey.Dispose() }
    if ($null -ne $probeProcess) {
        try {
            if ($probeStarted -and -not $probeProcess.HasExited) { $probeProcess.Kill() }
            $probeProcess.Dispose()
        } catch { }
    }
}
exit $probeExit
