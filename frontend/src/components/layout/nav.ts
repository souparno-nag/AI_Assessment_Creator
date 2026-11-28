import {
  Book,
  ChartPie,
  FileText,
  LayoutGrid,
  Library,
  Sparkles,
  Users,
  type LucideIcon
} from "lucide-react";

export type NavItem = {
  label: string;
  icon: LucideIcon;
  /** Items without an href are visual only for now. */
  href?: string;
};

export const SIDEBAR_NAV: NavItem[] = [
  { label: "Home", icon: LayoutGrid },
  { label: "My Groups", icon: Users },
  { label: "Assignments", icon: FileText, href: "/assignments" },
  { label: "AI Teacher's Toolkit", icon: Book },
  { label: "My Library", icon: ChartPie }
];

export const MOBILE_NAV: NavItem[] = [
  { label: "Home", icon: LayoutGrid },
  { label: "Assignments", icon: FileText, href: "/assignments" },
  { label: "Library", icon: Library },
  { label: "AI Toolkit", icon: Sparkles }
];

export function isActivePath(pathname: string, href?: string) {
  return Boolean(href) && (pathname === href || pathname.startsWith(`${href}/`));
}

export const SCHOOL = { name: "Delhi Public School", city: "Bokaro Steel City" };
export const USER = { name: "John Doe" };
