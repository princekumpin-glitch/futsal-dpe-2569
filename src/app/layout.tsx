import type { Metadata } from "next";
import "./globals.css";
import React from "react";
import ViewController from "@/components/ViewController";
import VisitorCounter from "@/components/VisitorCounter";

export const metadata: Metadata = {
  title: "ฟุตซอล กีฬาระหว่างโรงเรียน ประจำปีการศึกษา 2569",
  description: "รายงานผลการแข่งขันฟุตซอล กรมพลศึกษา ทันสมัย รวดเร็ว",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" data-theme="light" data-division="ก" data-age="U18" data-aspect-ratio="auto">
      <body>
        <div className="screen-wrapper">
          <header className="header-pattern" style={{ padding: '0.9rem 0' }}>
            <div className="container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.8rem', position: 'relative', zIndex: 1 }}>
              
              {/* Logo & Header Title */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <a href="/">
                  <img 
                    src="/logo.png" 
                    alt="กรมพลศึกษา" 
                    className="logo-anim"
                    style={{ height: '75px', width: 'auto' }} 
                  />
                </a>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <h1 className="text-gradient" style={{ fontSize: '1.45rem', margin: 0, fontWeight: 900 }}>
                    การแข่งขันฟุตซอล
                  </h1>
                  <span style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    กีฬาระหว่างโรงเรียน ประจำปีการศึกษา 2569
                  </span>
                </div>
              </div>

              {/* Right View Controller */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                <ViewController />
              </div>
            </div>
          </header>

          <main className="container main-content">
            {children}
          </main>

          <footer className="site-footer">
            <div className="container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
              <div>
                <p>จำนวนการเข้าชม: <VisitorCounter /> ครั้ง</p>
              </div>
              <div>
                <p className="credits">กลุ่มวิจัยและพัฒนา สำนักการกีฬา กรมพลศึกษา</p>
              </div>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
