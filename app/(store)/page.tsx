import { getBanners, getCategories, getHomeSections, getProducts, getSettings, getTestimonials } from "@/lib/data";
import { renderSection } from "@/components/store/Sections";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (!isSupabaseConfigured) return <SetupNotice />;

  const [settings, sections, categories, banners, testimonials] = await Promise.all([
    getSettings(),
    getHomeSections(),
    getCategories(),
    getBanners(),
    getTestimonials(),
  ]);

  let featured = await getProducts({ featured: true, limit: 8 });
  if (featured.length === 0) featured = await getProducts({ limit: 8 });

  const data = { settings, featured, categories, banners, testimonials };

  if (sections.length === 0) return <SetupNotice database />;
  return <>{sections.map((s) => renderSection(s, data))}</>;
}

function SetupNotice({ database = false }: { database?: boolean }) {
  return (
    <div className="container-x py-32 text-center">
      <h1 className="text-4xl">المتجر قيد الإعداد</h1>
      <p className="mx-auto mt-4 max-w-xl text-lg text-olive-800/80">
        {database
          ? "لم يتم العثور على محتوى الصفحة الرئيسية. شغّل ملف supabase/seed.sql داخل Supabase ثم حدّث الصفحة."
          : "لم يتم ربط قاعدة البيانات بعد. أضف متغيرات Supabase في ملف .env.local (أو في إعدادات الاستضافة) ثم أعد التشغيل."}
      </p>
    </div>
  );
}
