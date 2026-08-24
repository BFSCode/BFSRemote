import type { DiscoveredAgent } from "./types";

/**
 * Discovers agents on the local network by scanning a subnet for the
 * agent's discovery endpoint. This avoids native UDP modules so it
 * works inside Expo Go.
 *
 * @param subnetBase e.g. "192.168.0" (without the final octet)
 * @param port agent port
 */
export const scanSubnet = async (
  subnetBase: string,
  port: number,
  onFound?: (agent: DiscoveredAgent) => void,
  timeoutMs = 600
): Promise<DiscoveredAgent[]> => {
  const found: DiscoveredAgent[] = [];

  const probe = async (host: string): Promise<void> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`http://${host}:${port}/api/discover`, {
        signal: controller.signal,
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        name: string;
        platform: DiscoveredAgent["platform"];
      };
      const agent: DiscoveredAgent = {
        host,
        port,
        name: data.name,
        platform: data.platform,
      };
      found.push(agent);
      onFound?.(agent);
    } catch {
      // host not reachable / not an agent — ignore
    } finally {
      clearTimeout(timer);
    }
  };

  // Scan .1 .. .254 in batches to limit concurrent sockets.
  const hosts: string[] = [];
  for (let i = 1; i <= 254; i++) hosts.push(`${subnetBase}.${i}`);

  const batchSize = 32;
  for (let i = 0; i < hosts.length; i += batchSize) {
    const batch = hosts.slice(i, i + batchSize);
    await Promise.all(batch.map(probe));
  }

  return found;
};
