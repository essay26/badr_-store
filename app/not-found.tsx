import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <h1 className="text-6xl">٤٠٤</h1>
      <p className="mt-4 text-xl text-olive-800">الصفحة التي تبحث عنها غير موجودة.</p>
      <Link href="/" className="btn btn-primary mt-8">
        العودة إلى الرئيسية
      </Link>
    </main>
  );
}
