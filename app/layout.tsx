import "./globals.css";
import type { ReactNode } from "react";
import Tabs from "./tabs";

export const metadata = {
  title: "Gold Bot Live",
  description: "Live dashboard — ORB, FVG and Trend gold strategies, paper + real MT5 accounts",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Tabs />
        {children}
      </body>
    </html>
  );
}
