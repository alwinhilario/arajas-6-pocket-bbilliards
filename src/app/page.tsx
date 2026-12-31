"use client";

import React from "react";
import AllTableList from "@/components/me/all-table-list";
import BaleList from "@/components/me/bale-list";
import DailyRevenue, { useDailyRevenue } from "@/components/me/daily-revenue";
import DayRecordList from "@/components/me/day-records";
import InventoryList from "@/components/me/inventory-list";
import Locker from "@/components/me/locker";
import Membership from "@/components/me/membership";
import MonthlyRevenue from "@/components/me/monthly-revenue";
import PendingPaymentMonitor from "@/components/me/monthly-revenue/pending-payment-monitor";
import NameList from "@/components/me/name-list";
import NotPaidList from "@/components/me/not-paid-list";
import OverallExpenses from "@/components/me/day-records/overall-expenses";
import RevenueList from "@/components/me/revenue-list";
import Sidebar from "@/components/me/shared/sidebar";
import TopBar from "@/components/me/shared/top-bar";
import Tables from "@/components/me/tables/tables";
import Tournament from "@/components/me/tournament";
import UtangList from "@/components/me/utang-list";
import storage from "@/lib/localforage";
import { NAVIGATION, type PageId } from "./navigation";
import { SessionProvider } from "./provider";

const getTitle = (id: PageId) => {
  const page = NAVIGATION.flatMap(({ pages }) => [...pages]).find((item) => item.id === id);
  return page ? ("title" in page ? page.title : page.label) : "";
};

const exportData = async () => {
  const keys = await storage.keys();
  const data: Record<string, unknown> = {};
  for (const key of keys) {
    data[key] = await storage.getItem(key);
  }

  const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ipad-localforage-export.json";
  a.click();
};

function App() {
  const [page, setPage] = React.useState<PageId>("home");
  const revenue = useDailyRevenue();

  const navigate = (next: PageId) => {
    setPage(next);
    window.scrollTo(0, 0);
  };

  const screens: Record<PageId, React.ReactNode> = {
    home: (
      <>
        <Tables />
        <DayRecordList kind='order' />
        <DailyRevenue data={revenue} />
      </>
    ),
    plasada: <DayRecordList kind='plasada' />,
    expenses: (
      <>
        <DayRecordList kind='expense' />
        <OverallExpenses />
      </>
    ),
    remarks: <DayRecordList kind='remark' />,
    pending: <NotPaidList />,
    bale: <BaleList />,
    utang: <UtangList />,
    revenue: (
      <>
        <RevenueList />
        <MonthlyRevenue />
      </>
    ),
    tables: <AllTableList />,
    inventory: <InventoryList />,
    players: <NameList />,
    membership: <Membership />,
    locker: <Locker />,
    tournament: <Tournament />,
  };

  return (
    <div className='flex min-h-dvh'>
      <PendingPaymentMonitor />
      <Sidebar page={page} onNavigate={navigate} onExport={() => void exportData()} />
      <div className='min-w-0 flex-1'>
        <TopBar title={getTitle(page)} revenue={revenue} onOpenTables={() => navigate("home")} />
        <main className='space-y-4 p-4 pb-10'>{screens[page]}</main>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <SessionProvider>
      <App />
    </SessionProvider>
  );
}
