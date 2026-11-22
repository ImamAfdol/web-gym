import { useState } from "react";

export default function Navbar({
  activeMenu,
  setActiveMenu,
  isVip,
  onRestrictedClick,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { name: "Home", label: "Home" },
    { name: "About", label: "About Us" },
    { name: "Training", label: "Training" },
    { name: "Nutrition", label: "Nutrition" },
    { name: "AICoach", label: "AI Coach" },
    { name: "Contact", label: "Contact" },
  ];

  const handleMenuClick = (name) => {
    setActiveMenu(name);
    setMobileMenuOpen(false);
  };

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-black/80 backdrop-blur-md border-b border-gray-800 w-full">
      {/* Mengubah max-w-7xl mx-auto menjadi w-full px-6 md:px-12 */}
      <div className="w-full px-6 md:px-12 h-20 flex items-center justify-between">
        {/* Logo / Judul Brand */}
        <div
          onClick={() => handleMenuClick("Home")}
          className="cursor-pointer flex items-center space-x-2"
        >
          <span className="text-2xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-white via-gray-200 to-lime-400">
            GYM
          </span>
          <span className="text-xs bg-zinc-800 text-gray-300 px-2 py-0.5 rounded border border-zinc-700">
            {isVip ? "VIP PRO" : "FREE"}
          </span>
        </div>

        {/* Menu Navigasi Desktop */}
        <div className="hidden md:flex items-center space-x-8">
          {navItems.map((item) => {
            const isActive = activeMenu === item.name;
            return (
              <button
                key={item.name}
                onClick={() => handleMenuClick(item.name)}
                className={`text-sm font-semibold tracking-wider transition-colors duration-200 ${
                  isActive
                    ? "text-lime-400 border-b-2 border-lime-400 pb-1"
                    : "text-gray-300 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Tombol Status VIP / Upgrade */}
        <div className="hidden md:flex items-center space-x-4">
          {!isVip ? (
            <button
              onClick={onRestrictedClick}
              className="bg-lime-400 hover:bg-lime-300 text-black font-bold px-5 py-2.5 rounded-xl text-sm transition-all duration-200 shadow-lg shadow-lime-400/20"
            >
              Member Upgrade
            </button>
          ) : (
            <div className="bg-gradient-to-r from-amber-500 to-yellow-300 text-black font-extrabold px-4 py-2 rounded-xl text-xs tracking-wider shadow-lg shadow-yellow-500/20">
              VIP MEMBER
            </div>
          )}
        </div>

        {/* Tombol Menu Hamburger untuk Mobile */}
        <div className="md:hidden flex items-center">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="text-gray-300 hover:text-white focus:outline-none"
          >
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              {mobileMenuOpen ? (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M6 18L18 6M6 6l12 12"
                />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 6h16M4 12h16M4 18h16"
                />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Dropdown Menu Mobile */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-zinc-900 border-b border-gray-800 px-6 py-4 space-y-3 w-full">
          {navItems.map((item) => (
            <button
              key={item.name}
              onClick={() => handleMenuClick(item.name)}
              className={`block w-full text-left py-2 text-sm font-semibold tracking-wider ${
                activeMenu === item.name ? "text-lime-400" : "text-gray-300"
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-2 border-t border-gray-800">
            {!isVip ? (
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  onRestrictedClick();
                }}
                className="w-full bg-lime-400 text-black font-bold py-2.5 rounded-xl text-sm text-center"
              >
                UPGRADE VIP
              </button>
            ) : (
              <div className="w-full bg-yellow-400 text-black font-extrabold py-2.5 rounded-xl text-xs text-center tracking-wider">
                👑 VIP MEMBER
              </div>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
