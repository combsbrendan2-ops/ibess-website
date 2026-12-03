/**
 * Templates remount on every navigation, so this wrapper replays its entrance
 * each time someone opens a hub section. The layout (sidebar) stays mounted.
 */
export default function HubTemplate({ children }: { children: React.ReactNode }) {
  return <div className="hub-section min-w-0">{children}</div>;
}
