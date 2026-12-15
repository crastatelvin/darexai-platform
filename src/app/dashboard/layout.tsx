'use client';

import { useState, useEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { 
  LayoutDashboard, 
  Users, 
  Bot, 
  Mail, 
  Zap, 
  LogOut,
  Sparkles,
  Building2,
  MessageSquare,
  ListTodo,
  Settings,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X
} from 'lucide-react';
import Image from 'next/image';
import { authClient } from '@/lib/auth-client';

interface UserProfile {
  name: string;
  email: string;
  tenant: {
    name: string;
  };
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsedOverride, setCollapsedOverride] = useState<boolean | null>(null);

  // Persisted desktop sidebar preference, read hydration-safely.
  const storedCollapsed = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener('storage', onStoreChange);
      return () => window.removeEventListener('storage', onStoreChange);
    },
    () => {
      try {
        return localStorage.getItem('darexai-sidebar-collapsed') === '1';
      } catch {
        return false;
      }
    },
    () => false,
  );
  const collapsed = collapsedOverride ?? storedCollapsed;

  const toggleCollapsed = () => {
    const next = !collapsed;
    try {
      localStorage.setItem('darexai-sidebar-collapsed', next ? '1' : '0');
    } catch {
      // ignore storage failures
    }
    setCollapsedOverride(next);
  };

  useEffect(() => {
    async function fetchProfile() {
      try {
        const res = await fetch('/api/auth/me');
        if (res.ok) {
          const data = await res.json();
          setProfile(data);
        } else {
          // If 401, redirect to home
          router.push('/');
        }
      } catch (err) {
        console.error(err);
      }
    }
    fetchProfile();
  }, [router]);

  const handleLogout = async () => {
    await authClient.signOut().catch(() => {});
    router.push('/');
  };

  const navItems = [
    { name: 'Overview', href: '/dashboard', icon: LayoutDashboard },
    { name: 'CRM Pipeline', href: '/dashboard/crm', icon: Users },
    { name: 'AI Business Agent', href: '/dashboard/agent', icon: Bot },
    { name: 'WhatsApp Inbox', href: '/dashboard/whatsapp', icon: MessageSquare },
    { name: 'Unified Inbox', href: '/dashboard/timeline', icon: Mail },
    { name: 'Lead Automation', href: '/dashboard/automation', icon: Zap },
    { name: 'Tasks', href: '/dashboard/tasks', icon: ListTodo },
    { name: 'Settings', href: '/dashboard/settings', icon: Settings },
  ];

  return (
    <div className="flex h-screen bg-zinc-950 text-zinc-100 overflow-hidden font-sans">
      
      {/* Mobile overlay */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 md:hidden cursor-default"
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed md:static z-50 h-full shrink-0 border-r border-zinc-800 bg-zinc-950 md:bg-zinc-900/40 backdrop-blur-md flex flex-col justify-between transition-all duration-300 ${
          collapsed ? 'w-64 p-6 md:w-[76px] md:p-3' : 'w-64 p-6'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
      >
        <div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
            className="md:hidden float-right p-1.5 -mt-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800/70 transition"
          >
            <X className="w-5 h-5" />
          </button>
          {/* Logo */}
          <div className={`flex items-center px-2 mb-8 ${collapsed ? 'md:justify-center md:px-0' : ''}`}>
            <Image
              src="/images/darexai-logo.png"
              alt="DAREXAI logo"
              width={1022}
              height={648}
              priority
              className={`w-auto ${collapsed ? 'h-11 md:h-9' : 'h-11'}`}
            />
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const isActive = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.name : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition duration-200 ${
                    collapsed ? 'md:justify-center md:px-0' : ''
                  } ${
                    isActive
                      ? 'bg-blue-500/10 border border-blue-500/20 text-blue-400'
                      : 'text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className={collapsed ? 'md:hidden' : ''}>{item.name}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Profile Card / Footer */}
        <div className="border-t border-zinc-800 pt-4 space-y-4">
          {profile && (
            <>
            <div className={`px-2 ${collapsed ? 'md:hidden' : ''}`}>
              <div className="flex items-center gap-2 text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">
                <Building2 className="w-3.5 h-3.5" />
                {profile.tenant.name}
              </div>
              <div className="text-sm font-bold text-white truncate">{profile.name}</div>
              <div className="text-xs text-zinc-500 truncate">{profile.email}</div>
            </div>
            <div
              title={`${profile.name} — ${profile.email}`}
              className={`hidden ${collapsed ? 'md:flex' : 'md:hidden'} justify-center`}
            >
              <span className="w-9 h-9 rounded-full bg-blue-500/15 border border-blue-500/25 text-blue-300 flex items-center justify-center text-sm font-bold uppercase">
                {profile.name.charAt(0)}
              </span>
            </div>
            </>
          )}
          
          <button
            onClick={handleLogout}
            title={collapsed ? 'Logout' : undefined}
            className={`flex items-center gap-3 px-3 py-2.5 w-full rounded-lg text-sm font-medium text-red-400 hover:bg-red-500/5 transition cursor-pointer ${collapsed ? 'md:justify-center md:px-0' : ''}`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className={collapsed ? 'md:hidden' : ''}>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        
        {/* Header */}
        <header className="h-16 border-b border-zinc-800 px-4 md:px-8 flex items-center justify-between bg-zinc-900/10 backdrop-blur">
          <div className="text-zinc-400 text-sm flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open sidebar"
              className="md:hidden p-2 -ml-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800/70 transition"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!collapsed}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden md:inline-flex p-2 -ml-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800/70 transition"
            >
              {collapsed ? <PanelLeftOpen className="w-5 h-5" /> : <PanelLeftClose className="w-5 h-5" />}
            </button>
            <Sparkles className="w-4 h-4 text-blue-400 animate-pulse" />
            Platform status: <span className="text-emerald-400 font-semibold flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Active</span>
          </div>

          <div className="flex items-center gap-4">
            <div className="px-3 py-1 rounded bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-300">
              Multi-tenant sandbox mode
            </div>
          </div>
        </header>

        {/* Dynamic Page Content */}
        <main className="flex-1 overflow-y-auto p-8 bg-zinc-950 relative">
          <div className="absolute top-0 right-0 w-96 h-96 bg-blue-600/5 rounded-full blur-3xl -z-10 pointer-events-none"></div>
          {children}
        </main>
      </div>
    </div>
  );
}
