import { toastManager } from "@/components/ui/toast";

/** Browsers can refuse clipboard access, so failure needs its own message. */
export async function copyText(text: string, copiedTitle: string) {
  try {
    await navigator.clipboard.writeText(text);
    toastManager.add({ title: copiedTitle, type: "success" });
  } catch {
    toastManager.add({
      description: "Select the text and copy it by hand.",
      title: "Your browser blocked copying",
      type: "error",
    });
  }
}
