import { createFileRoute } from "@tanstack/react-router";
import { Messenger } from '@/components/flux/messenger';
export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: 'FLUX — الدردشات والتواصل' },
    { name: 'description', content: 'محادثاتك وحالاتك ومجتمعاتك في FLUX، مساحة عربية للتواصل بخصوصية.' },
    { property: 'og:title', content: 'FLUX — الدردشات والتواصل' },
    { property: 'og:description', content: 'ابقَ على تواصل مع من تحب في FLUX.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: Messenger,
});
