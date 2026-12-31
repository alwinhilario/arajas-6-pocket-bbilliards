import {
  ChartColumn,
  CircleAlert,
  Coins,
  HandCoins,
  History,
  House,
  IdCard,
  Lock,
  NotebookPen,
  Package,
  StickyNote,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";

export const NAVIGATION = [
  {
    group: "Every day",
    pages: [
      { id: "home", label: "Home", title: "Tables & Orders", icon: House },
      { id: "plasada", label: "Plasada", icon: Coins },
      { id: "expenses", label: "Expenses", icon: Wallet },
      { id: "remarks", label: "Remarks", icon: StickyNote },
    ],
  },
  {
    group: "Money owed",
    pages: [
      { id: "pending", label: "Pending", title: "Pending Payment", icon: CircleAlert },
      { id: "bale", label: "Bale", title: "Bale / Bali sa Sahod", icon: HandCoins },
      { id: "utang", label: "Utang", icon: NotebookPen },
    ],
  },
  {
    group: "Reports",
    pages: [
      { id: "revenue", label: "Revenue", icon: ChartColumn },
      { id: "tables", label: "Tables", title: "Table History Today", icon: History },
    ],
  },
  {
    group: "Manage",
    pages: [
      { id: "inventory", label: "Inventory", icon: Package },
      { id: "players", label: "Players", icon: Users },
      { id: "membership", label: "Members", title: "Membership", icon: IdCard },
      { id: "locker", label: "Locker", icon: Lock },
      { id: "tournament", label: "Tournament", icon: Trophy },
    ],
  },
] as const;

export type PageId = (typeof NAVIGATION)[number]["pages"][number]["id"];
