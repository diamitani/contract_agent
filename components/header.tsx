"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { LogOut, Menu, FileText, Sparkles, LayoutDashboard } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Sheet, SheetContent, SheetTrigger, SheetClose } from "@/components/ui/sheet"
import { useState } from "react"
import { useFirebase } from "@/lib/firebase/provider"

export function Header() {
  const pathname = usePathname()
  const router = useRouter()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { user, profile, authReady, logOut } = useFirebase()

  const displayName = profile?.stageName || profile?.displayName || user?.displayName || "Artist"
  const initial = displayName[0]?.toUpperCase() || "A"

  const navLinks = [
    { href: "/generate", label: "Contract Agent" },
    { href: "/templates", label: "Templates" },
    { href: "/pricing", label: "Pricing" },
    { href: "/dashboard", label: "Dashboard" },
  ]

  const handleLogout = async () => {
    await logOut()
    router.push("/")
  }

  return (
    <header className="border-b border-white/[0.08] bg-[#050505]/90 backdrop-blur-md sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Artispreneur Crest + Single-line Brand Wordmark */}
        <Link
          href="/"
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group"
        >
          <img
            src="/assets/aistudio/artispreneur-logo_810f79e5.png"
            alt="Artispreneur"
            className="h-8 w-8 object-contain shrink-0 transition-transform duration-200 group-hover:scale-105"
          />
          <span className="font-serif text-lg sm:text-xl font-bold tracking-tight text-[#FAFAFA]">
            Artispreneur<span className="text-[#C9A227]">Contracts</span>
          </span>
        </Link>

        {/* Zone 2: 4 Clean Single-Line Nav Links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Main navigation">
          {navLinks.map((link) => {
            const active =
              link.href === "/" ? pathname === "/" : pathname?.startsWith(link.href)
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  active
                    ? "text-[#C9A227]"
                    : "text-white/60 hover:text-white"
                }`}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>

        {/* Zone 3: Single Primary Action or Account Menu */}
        <div className="hidden md:flex items-center shrink-0">
          {!authReady ? (
            <div className="h-9 w-24 rounded-md bg-white/5 animate-pulse" />
          ) : user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className="h-9 px-2.5 gap-2.5 rounded-md border border-white/10 hover:bg-white/5 whitespace-nowrap shrink-0"
                >
                  <Avatar className="h-6 w-6">
                    <AvatarFallback className="text-[11px] font-bold bg-[#CC0000] text-white">
                      {initial}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-sm font-medium text-white/90 max-w-[130px] truncate">
                    {displayName}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="w-56 bg-[#0A0A0A] border-white/10"
                align="end"
              >
                <div className="px-3 py-2">
                  <p className="text-sm font-semibold text-white truncate">{displayName}</p>
                  <p className="text-xs text-white/45 truncate">{user.email}</p>
                </div>
                <DropdownMenuSeparator className="bg-white/10" />
                <DropdownMenuItem asChild className="text-white/80 focus:text-white cursor-pointer">
                  <Link href="/dashboard">
                    <LayoutDashboard className="mr-2 h-4 w-4" />
                    Vault & Signatures
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="text-white/80 focus:text-white cursor-pointer">
                  <Link href="/generate">
                    <Sparkles className="mr-2 h-4 w-4" />
                    Contract Agent
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="text-white/80 focus:text-white cursor-pointer">
                  <Link href="/templates">
                    <FileText className="mr-2 h-4 w-4" />
                    30 Contract Library
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-white/10" />
                <DropdownMenuItem
                  onClick={handleLogout}
                  className="text-red-400 focus:text-red-300 cursor-pointer"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Link
              href="/auth/sign-in"
              className="inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-[#CC0000] hover:bg-[#b30000] rounded-md transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>
          )}
        </div>

        {/* Mobile Menu */}
        <div className="flex md:hidden items-center gap-2 shrink-0">
          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="h-10 w-10 text-white/75">
                <Menu className="h-5 w-5" />
                <span className="sr-only">Open menu</span>
              </Button>
            </SheetTrigger>
            <SheetContent
              side="right"
              className="w-[280px] border-l border-white/10 bg-[#050505]"
            >
              <div className="flex flex-col h-full pt-4">
                <div className="pb-5 border-b border-white/10 flex items-center gap-2.5">
                  <img
                    src="/assets/aistudio/artispreneur-logo_810f79e5.png"
                    alt="Artispreneur"
                    className="h-7 w-7 object-contain shrink-0"
                  />
                  <span className="font-serif text-lg font-bold text-white">
                    Artispreneur<span className="text-[#C9A227]">Contracts</span>
                  </span>
                </div>
                <nav className="flex flex-col gap-1 py-6 flex-1">
                  {navLinks.map((link) => {
                    const active =
                      link.href === "/" ? pathname === "/" : pathname?.startsWith(link.href)
                    return (
                      <SheetClose asChild key={link.href}>
                        <Link
                          href={link.href}
                          className={`px-3 py-3 rounded-md text-sm font-medium transition-colors ${
                            active
                              ? "bg-[#C9A227]/10 text-[#C9A227]"
                              : "text-white/70 hover:text-white hover:bg-white/5"
                          }`}
                        >
                          {link.label}
                        </Link>
                      </SheetClose>
                    )
                  })}
                </nav>
                <div className="pt-5 border-t border-white/10">
                  {user ? (
                    <div className="space-y-3">
                      <div className="px-2">
                        <p className="text-sm font-semibold text-white truncate">{displayName}</p>
                        <p className="text-xs text-white/45 truncate">{user.email}</p>
                      </div>
                      <SheetClose asChild>
                        <Button
                          onClick={handleLogout}
                          variant="outline"
                          className="w-full border-white/15 bg-transparent text-red-400 hover:bg-white/5"
                        >
                          Sign Out
                        </Button>
                      </SheetClose>
                    </div>
                  ) : (
                    <SheetClose asChild>
                      <Link
                        href="/auth/sign-in"
                        className="block w-full text-center px-4 py-2.5 text-sm font-semibold text-white bg-[#CC0000] rounded-md"
                      >
                        Sign In
                      </Link>
                    </SheetClose>
                  )}
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  )
}
