import { ENV_BADGE } from "../env.ts";

export function EnvBadge() {
  if (!ENV_BADGE) return null;
  return (
    <span
      data-testid="env-badge"
      className="pointer-events-none fixed top-[max(0.45rem,env(safe-area-inset-top))] right-2 z-40 rounded-full bg-[#3d302c] px-2 py-0.5 text-[10px] font-black tracking-[0.16em] text-white"
    >
      {ENV_BADGE}
    </span>
  );
}
