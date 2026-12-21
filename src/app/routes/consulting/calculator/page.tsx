"use client";

import { usePathname } from "next/navigation";
import Layout from "../../../components/Layout";

import Calculator from "./Calculator";
export default function OfferCalculatorPage() {
  const currentPath = usePathname() ?? "";
  return <Layout currentPath={currentPath}><Calculator /></Layout>;
}
