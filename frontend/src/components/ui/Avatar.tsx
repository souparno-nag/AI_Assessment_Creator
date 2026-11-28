import { cn } from "@/lib/cn";

type AvatarProps = {
  name: string;
  className?: string;
  tone?: "peach" | "dark";
};

export function Avatar({ name, className, tone = "peach" }: AvatarProps) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-semibold",
        tone === "peach"
          ? "bg-gradient-to-br from-[#FFD9C7] to-[#F6A98A] text-[#7A2E12]"
          : "bg-gradient-to-br from-[#4A4A4A] to-[#1C1C1C] text-white",
        className
      )}
    >
      {initials}
    </span>
  );
}
