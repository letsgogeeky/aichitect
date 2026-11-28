import Link from "next/link";
import { IconArrowRight } from "@/components/icons";

interface Props {
  eyebrow: string;
  title: string;
  /** Optional "see all" link on the right. */
  action?: { label: string; href: string };
}

export default function SectionHeader({ eyebrow, title, action }: Props) {
  return (
    <div className="flex items-end justify-between gap-4 flex-wrap mb-5">
      <div>
        <p
          className="text-xs font-semibold uppercase tracking-[0.1em] mb-1"
          style={{ color: "var(--text-muted)" }}
        >
          {eyebrow}
        </p>
        <h2
          className="text-xl sm:text-2xl font-bold tracking-tight m-0"
          style={{ color: "var(--text-primary)" }}
        >
          {title}
        </h2>
      </div>
      {action && (
        <Link
          href={action.href}
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
          style={{ color: "var(--text-secondary)" }}
        >
          {action.label}
          <IconArrowRight />
        </Link>
      )}
    </div>
  );
}
