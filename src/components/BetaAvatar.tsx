type AvatarProps = { avatarId?: string | null; name?: string | null; className?: string };

export function BetaAvatar({ avatarId, name, className = "" }: AvatarProps) {
  const color = avatarId === "rose" || avatarId === "blue" || avatarId === "green" ? avatarId : "violet";
  const initial = Array.from(name?.trim() || "")[0]?.toLocaleUpperCase("it") || "·";
  return <span aria-hidden="true" className={`beta-avatar beta-avatar--${color} ${className}`}>{initial}</span>;
}
