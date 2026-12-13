import { describe, expect, it } from 'vitest';
import { windowsFirewallLaunch } from './firewallRule.js';

describe('windows firewall launch', () => {
  it('asks Windows to elevate and limits the rule to Tailscale', () => {
    const launch = windowsFirewallLaunch(47321);
    expect('error' in launch).toBe(false);
    if ('error' in launch) return;
    expect(launch.file).toBe('powershell.exe');
    expect(launch.args.join(' ')).toContain('-Verb RunAs');
    const encoded = launch.args.join(' ').match(/-EncodedCommand','([A-Za-z0-9+/=]+)/)?.[1] ?? '';
    const script = Buffer.from(encoded, 'base64').toString('utf16le');
    expect(script).toContain('localport=47321');
    expect(script).toContain('remoteip=100.64.0.0/10,127.0.0.1');
    expect(script).not.toContain('netsh advfirewall firewall add rule name="Business Control Centre library" dir=in');
  });

  it('refuses a port that is not a TCP port', () => {
    expect(windowsFirewallLaunch(0)).toEqual({ error: 'The library port is not a valid firewall port.' });
  });
});