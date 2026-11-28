import Link from "next/link";
import Logo from "@/components/ui/Logo";
import { IconGitHub } from "@/components/icons";
import { GITHUB_URL, SITE_HOST } from "@/lib/constants";

const LINKS = [
  { label: "Graph", href: "/explore" },
  { label: "Stacks", href: "/stacks" },
  { label: "Builder", href: "/builder" },
  { label: "Simulate", href: "/simulate" },
  { label: "Compare", href: "/compare" },
  { label: "Genome", href: "/genome" },
  { label: "Pulse", href: "/pulse" },
  { label: "Activity", href: "/feed" },
  { label: "Changelog", href: "/changelog" },
  { label: "MCP", href: "/mcp" },
  { label: "Privacy", href: "/privacy" },
];

export default function LandingFooter() {
  return (
    <footer style={{ borderTop: "1px solid var(--border)" }}>
      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Logo size={24} id="footer-logo-g" />
            <p className="text-sm m-0" style={{ color: "var(--text-secondary)" }}>
              Open source. Suggest a tool, fix a stack, or send a PR.
            </p>
          </div>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg text-[13px] font-semibold self-start"
            style={{ background: "var(--text-primary)", color: "var(--bg)" }}
          >
            <IconGitHub />
            GitHub
          </a>
        </div>
        <nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Footer">
          {LINKS.map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              className="text-xs hover:underline"
              style={{ color: "var(--text-muted)" }}
            >
              {label}
            </Link>
          ))}
          <span className="text-xs sm:ml-auto" style={{ color: "var(--text-muted)" }}>
            {SITE_HOST}
          </span>
        </nav>
      </div>
    </footer>
  );
}
