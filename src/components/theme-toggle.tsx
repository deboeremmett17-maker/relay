"use client";
import clsx from "clsx";
import { motion } from "framer-motion";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

const OPTIONS = [
  { id: "light", icon: Sun, label: "Light" },
  { id: "dark", icon: Moon, label: "Dark" },
  { id: "system", icon: Monitor, label: "System" },
] as const;

export function ThemeToggle({ compact }: { compact?: boolean }) {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (compact) {
    const dark = mounted && resolvedTheme === "dark";
    return (
      <button
        onClick={() => setTheme(dark ? "light" : "dark")}
        className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text"
        aria-label="Toggle theme"
      >
        {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      </button>
    );
  }

  return (
    <div className="flex rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Theme">
      {OPTIONS.map(({ id, icon: Icon, label }) => {
        const active = mounted && theme === id;
        return (
          <button
            key={id}
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={() => setTheme(id)}
            className={clsx("relative flex flex-1 items-center justify-center rounded-lg py-1.5", active ? "text-text" : "text-subtle hover:text-muted")}
          >
            {active && (
              <motion.span layoutId="theme-pill" className="absolute inset-0 rounded-lg bg-surface shadow-card" transition={{ type: "spring", stiffness: 500, damping: 35 }} />
            )}
            <Icon className="relative h-4 w-4" />
          </button>
        );
      })}
    </div>
  );
}
