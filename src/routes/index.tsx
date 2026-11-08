import { createFileRoute } from "@tanstack/react-router";
import { Messenger } from '@/components/flux/messenger';
export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: 'FLUX | فلوكس — منصة المحادثات والتواصل الفوري' },
    { name: 'description', content: 'فلوكس (FLUX) تطبيق مراسلة ومكالمات صوت وفيديو، حالات يومية، مجتمعات وقنوات تفاعلية بتصميم عربي متكامل.' },
    { name: 'keywords', content: 'FLUX, فلوكس, شات فلوكس, برنامج مراسلة عربي, مكالمات فيديو, محادثات, مجتمعات' },
    { property: 'og:title', content: 'FLUX — مساحتك للتواصل العربي الفوري' },
    { property: 'og:description', content: 'محادثات فورية، مكالمات صوت وفيديو، ومجتمعات وقنوات عربية.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: Messenger,
});
