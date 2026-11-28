import { PageEnter } from '@/components/app/PageEnter';

// A new page fades in and rises 8 px (0.45 s sap) on every navigation inside the app.
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <PageEnter>{children}</PageEnter>;
}
