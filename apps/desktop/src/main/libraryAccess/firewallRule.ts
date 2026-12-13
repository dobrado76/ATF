/** Launch an elevated netsh so Windows can show the administrator prompt. A direct netsh call cannot. */
export function windowsFirewallLaunch(port: number): { file: string; args: string[] } | { error: string } {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { error: 'The library port is not a valid firewall port.' };
  }
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$name = 'Business Control Centre library'",
    'netsh advfirewall firewall delete rule name="$name" | Out-Null',
    `netsh advfirewall firewall add rule name="$name" dir=in action=allow protocol=TCP localport=${port} remoteip=100.64.0.0/10,127.0.0.1`,
    'exit $LASTEXITCODE',
  ].join('\n');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const launcher = [
    `$p = Start-Process -FilePath powershell.exe -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','${encoded}') -Verb RunAs -Wait -PassThru`,
    'if (-not $p) { exit 1 }',
    'exit $p.ExitCode',
  ].join('\n');
  return {
    file: 'powershell.exe',
    args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', launcher],
  };
}
