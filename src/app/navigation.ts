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
  ShoppingCart,
  StickyNote,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";

export const NAVIGATION = [
  {
    group: "",
    pages: [
      { id: "home", label: "Home", title: "Tables", icon: House },
      { id: "orders", label: "Orders", icon: ShoppingCart },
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
    group: "",
    pages: [
      { id: "revenue", label: "Revenue", icon: ChartColumn },
      { id: "tables", label: "Tables", title: "Table History Today", icon: History },
    ],
  },
  {
    group: "Manage",
    pages: [
      { id: "tournament", label: "Tournament", icon: Trophy },
      { id: "membership", label: "Members", title: "Membership", icon: IdCard },
      { id: "locker", label: "Locker", icon: Lock },
      { id: "inventory", label: "Inventory", icon: Package },
      { id: "players", label: "Players", icon: Users },
    ],
  },
] as const;

export type PageId = (typeof NAVIGATION)[number]["pages"][number]["id"];
