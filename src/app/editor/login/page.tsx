import { LoginForm } from "@/app/admin/login/LoginForm";
export const metadata = {
  title: "Editor sign in",
  robots: { index: false, follow: false },
};
export default function EditorLogin() {
  return <LoginForm journal />;
}
