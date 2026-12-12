import Link from "next/link";

export default function NoAccessPage() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <h1 className="text-3xl">ليست لديك صلاحية لهذا القسم</h1>
      <p className="mt-3 text-olive-800/75">إذا كنت تحتاج الوصول إليه، اطلب من مالك المتجر تفعيل الصلاحية من صفحة «الموظفون والصلاحيات».</p>
      <Link href="/admin" className="btn btn-primary mt-6">العودة للوحة المعلومات</Link>
    </div>
  );
}
