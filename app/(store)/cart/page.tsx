import type { Metadata } from "next";
import { CartView } from "@/components/store/CartView";

export const metadata: Metadata = { title: "السلة" };

export default function CartPage() {
  return (
    <div className="container-x py-12 sm:py-16">
      <h1 className="mb-10 text-4xl sm:text-5xl">سلة التسوق</h1>
      <CartView />
    </div>
  );
}
