import clsx from "clsx";
import { FaFacebookF, FaInstagram, FaLinkedinIn, FaPinterestP, FaTiktok, FaXTwitter, FaYoutube } from "react-icons/fa6";
import { PLATFORMS, type PlatformId } from "@/lib/platforms/meta";

const ICONS: Record<PlatformId, React.ComponentType<{ className?: string }>> = {
  instagram: FaInstagram,
  facebook: FaFacebookF,
  tiktok: FaTiktok,
  x: FaXTwitter,
  linkedin: FaLinkedinIn,
  pinterest: FaPinterestP,
  youtube: FaYoutube,
};

const BG: Record<PlatformId, string> = {
  instagram: "linear-gradient(45deg,#feda75 0%,#fa7e1e 25%,#d62976 50%,#962fbf 75%,#4f5bd5 100%)",
  facebook: "#1877F2",
  tiktok: "#010101",
  x: "#000000",
  linkedin: "#0A66C2",
  pinterest: "#E60023",
  youtube: "#FF0000",
};

/** A platform glyph on its brand-colored tile. */
export function PlatformIcon({ platform, size = "md", className }: { platform: PlatformId; size?: "xs" | "sm" | "md" | "lg"; className?: string }) {
  const Icon = ICONS[platform];
  const box = { xs: "h-4 w-4 rounded-[5px]", sm: "h-6 w-6 rounded-md", md: "h-8 w-8 rounded-lg", lg: "h-11 w-11 rounded-xl" }[size];
  const glyph = { xs: "h-2.5 w-2.5", sm: "h-3.5 w-3.5", md: "h-4 w-4", lg: "h-5 w-5" }[size];
  return (
    <span
      className={clsx("inline-flex shrink-0 items-center justify-center text-white ring-1 ring-white/10", box, className)}
      style={{ background: BG[platform] }}
      title={PLATFORMS[platform].name}
    >
      <Icon className={glyph} />
    </span>
  );
}

/** Account avatar with a small platform badge in the corner. */
export function AccountAvatar({ platform, name, avatarUrl, size = 40 }: { platform: PlatformId; name: string; avatarUrl: string | null; size?: number }) {
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" className="h-full w-full rounded-full object-cover ring-1 ring-border" referrerPolicy="no-referrer" />
      ) : (
        <span
          className="flex items-center justify-center rounded-full bg-surface-3 font-semibold leading-none text-muted ring-1 ring-border"
          style={{ width: size, height: size, fontSize: size * 0.4 }}
        >
          {name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="absolute -bottom-0.5 -right-0.5 rounded-[6px] ring-2 ring-surface">
        <PlatformIcon platform={platform} size="xs" />
      </span>
    </span>
  );
}
