import { intlTag, pageLocale } from '@/lib/locale';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Container, Section, cn } from '@broker/ui';
import { formatDate } from '@broker/utils';
import { Link } from '@/i18n/navigation';
import { getCms, staticParamsFromCms } from '@/lib/cms';
import { MarkdownText } from '@/components/MarkdownText';

interface PageParams {
  params: { locale: string; document: string };
}

async function legalDocuments(locale: string) {
  const { items } = await getCms('legal', { locale: pageLocale(locale) });
  return items;
}

export function generateStaticParams({ params }: { params: { locale: string } }) {
  return staticParamsFromCms(async () =>
    (await legalDocuments(params.locale)).map((d) => ({ document: d.slug })),
  );
}

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const doc = (await legalDocuments(params.locale)).find((d) => d.slug === params.document);
  if (!doc) return {};
  return { title: doc.title, description: doc.intro };
}

export default async function LegalDocumentPage({ params }: PageParams) {
  setRequestLocale(params.locale);

  const documents = await legalDocuments(params.locale);
  const doc = documents.find((d) => d.slug === params.document);
  if (!doc) notFound();

  const t = await getTranslations('legal');
  const intlLocale = intlTag(params.locale);

  return (
    <Section className="py-10 md:py-14">
      <Container>
        <div className="grid gap-10 lg:grid-cols-[260px_1fr] lg:gap-16">
          <nav aria-label={t('navAria')} className="lg:sticky lg:top-24 lg:self-start">
            <h2 className="text-sm font-semibold text-primary">{t('navTitle')}</h2>
            <ul className="mt-3 flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0"
                style={{ scrollbarWidth: 'none' }}>
              {documents.map((d) => (
                <li key={d.slug} className="shrink-0">
                  <Link
                    href={`/legal/${d.slug}`}
                    aria-current={d.slug === doc.slug ? 'page' : undefined}
                    className={cn(
                      'block whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors lg:whitespace-normal',
                      d.slug === doc.slug
                        ? 'bg-accent/10 font-medium text-accent'
                        : 'text-secondary hover:bg-primary/5 hover:text-primary',
                    )}
                  >
                    {d.title}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <article className="max-w-3xl">
            <h1 className="text-3xl font-semibold tracking-tight text-primary sm:text-4xl">
              {doc.title}
            </h1>
            <p className="mt-2 text-sm text-secondary">
              {t('updated', { date: formatDate(doc.updatedAt, intlLocale) })}
            </p>
            {doc.intro ? <p className="mt-6 leading-relaxed text-secondary">{doc.intro}</p> : null}

            <div className="mt-10 space-y-10">
              {doc.sections.map((section, i) => (
                <section key={`${i}-${section.heading}`}>
                  {/* Документ без разделов (сплошной текст) — раздел без заголовка. */}
                  {section.heading ? <h2 className="text-xl font-semibold text-primary">{section.heading}</h2> : null}
                  <div className={section.heading ? 'mt-3 space-y-4' : 'space-y-4'}>
                    {section.paragraphsMarkdown.map((p, i) => (
                      <MarkdownText key={i} markdown={p} paragraphClassName="leading-relaxed text-primary/85" />
                    ))}
                  </div>
                </section>
              ))}
            </div>

            <p className="mt-12 rounded-2xl border border-border bg-card p-5 text-sm leading-relaxed text-secondary">
              {t.rich('questions', {
                link: (chunks) => (
                  <Link href="/company/contacts" className="text-accent hover:underline">
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          </article>
        </div>
      </Container>
    </Section>
  );
}
