import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSubjectBySlug, getResources, getSpecialPageData, getSubjectPyqAnalysis } from '../../../../../../services/apiService';
import SubjectResourcesClient from '../../../../../../components/SubjectResourcesClient';
import SubjectInsightsSection from '../../../../../../components/SubjectInsightsSection';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { AdContainer } from '@/components/blog/AdContainer';
import { AdUnit } from '@/components/blog/AdUnit';

// Generate metadata for SEO
export async function generateMetadata({ params }) {

  const { courseSlug, streamSlug, yearSlug, subjectSlug } = await params;

  try {
    const [subjectResponse, parentDataResponse] = await Promise.all([
      getSubjectBySlug(subjectSlug),
      getSpecialPageData(courseSlug, streamSlug, yearSlug)
    ]);

    if (subjectResponse.error || !subjectResponse.data) {
      if (subjectResponse.status === 404) {
        notFound();
      }
      throw new Error(`Failed to fetch subject metadata for ${subjectSlug} (status ${subjectResponse.status || 'unknown'})`);
    }

    const subject = subjectResponse.data;
    const parentData = parentDataResponse.data || {};
    const pageTitle = subject.name
      ? `${subject.name} - ${parentData.course?.name || ''} - Gyan Aangan`
      : "Subject Details - Gyan Aangan";
    const pageDescription = subject.meta_description || subject.description || "Subject details and resources on Gyan Aangan";

    return {
      title: pageTitle,
      description: pageDescription,
      openGraph: {
        title: pageTitle,
        description: pageDescription,
      },
      twitter: {
        card: 'summary_large_image',
        title: pageTitle,
        description: pageDescription,
      },
    };
  } catch (error) {
    if (error?.digest?.startsWith('NEXT_')) {
      throw error;
    }
    console.error('❌ [Subject Page] Error generating metadata:', error);
    throw error;
  }
}

export default async function NestedSubjectDetailPage({ params }) {

  const { courseSlug, streamSlug, yearSlug, subjectSlug } = await params;

  try {
    // Fetch all data in parallel
    const [subjectResponse, resourcesResponse, parentDataResponse, pyqAnalysisResponse] = await Promise.all([
      getSubjectBySlug(subjectSlug),
      getResources(1, 100, { subject_slug: subjectSlug }),
      getSpecialPageData(courseSlug, streamSlug, yearSlug),
      getSubjectPyqAnalysis(subjectSlug),
    ]);

    // Handle subject error -> 404 only on real 404; rethrow transient errors so ISR keeps stale cache
    if (subjectResponse.error || !subjectResponse.data) {
      if (subjectResponse.status === 404) {
        console.warn('❌ [Subject Page] Subject not found:', subjectSlug);
        notFound();
      }
      throw new Error(`Failed to fetch subject ${subjectSlug} (status ${subjectResponse.status || 'unknown'})`);
    }

    const subject = subjectResponse.data;

    // Handle resources
    let allResources = [];
    if (!resourcesResponse.error && resourcesResponse.data) {
      // Sort resources by updated_at date, most recent first
      allResources = (resourcesResponse.data.results || []).sort((a, b) =>
        new Date(b.updated_at_iso || b.updated_at) - new Date(a.updated_at_iso || a.updated_at)
      );
      // console.log('✅ [Subject Page] Resources loaded:', allResources.length);
    } else {
      console.warn('⚠️ [Subject Page] Failed to load resources');
    }

    // Handle parent data
    let parentData;
    if (!parentDataResponse.error && parentDataResponse.data) {
      parentData = parentDataResponse.data;
    } else {
      // Fallback parent data
      parentData = {
        course: { name: courseSlug, slug: courseSlug },
        stream: { name: streamSlug, slug: streamSlug },
        year: { name: yearSlug, slug: yearSlug }
      };
      console.warn('⚠️ [Subject Page] Using fallback breadcrumb data');
    }

    const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://gyanaangan.in';

    const breadcrumbSchema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: SITE_URL,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Courses',
          item: `${SITE_URL}/courses`,
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: parentData.course?.name || courseSlug,
          item: `${SITE_URL}/${courseSlug}`,
        },
        {
          '@type': 'ListItem',
          position: 4,
          name: parentData.stream?.name || streamSlug,
          item: `${SITE_URL}/${courseSlug}/${streamSlug}`,
        },
        {
          '@type': 'ListItem',
          position: 5,
          name: parentData.year?.name || yearSlug,
          item: `${SITE_URL}/${courseSlug}/${streamSlug}/${yearSlug}`,
        },
        {
          '@type': 'ListItem',
          position: 6,
          name: subject.name,
          item: `${SITE_URL}/${courseSlug}/${streamSlug}/${yearSlug}/${subjectSlug}`,
        },
      ],
    };

    return (
      <main className="container mx-auto py-8 px-4 text-gray-100">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
        />
        <Breadcrumb className="mb-6 text-sm">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href="/">Home</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href="/courses">Courses</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href={`/${courseSlug}`} className="truncate max-w-[100px] sm:max-w-none" title={parentData.course?.name}>{parentData.course?.name || courseSlug}</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href={`/${courseSlug}/${streamSlug}`} className="truncate max-w-[100px] sm:max-w-none" title={parentData.stream?.name}>{parentData.stream?.name || streamSlug}</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href={`/${courseSlug}/${streamSlug}/${yearSlug}`} className="truncate max-w-[80px] sm:max-w-none" title={parentData.year?.name}>{parentData.year?.name || yearSlug}</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage className="truncate max-w-[100px] sm:max-w-none" title={subject.name}>{subject.name}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <header className="mb-6">
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-2">{subject.name}</h1>
          {subject.common_name && <p className="text-lg text-gray-400 mb-1">({subject.common_name})</p>}
          {subject.description && <p className="text-gray-300 mt-2 leading-relaxed">{subject.description}</p>}
        </header>
        <SubjectInsightsSection
          subject={subject}
          pyqAnalysis={pyqAnalysisResponse?.data || []}
          courseSlug={courseSlug}
          streamSlug={streamSlug}
          yearSlug={yearSlug}
        />
        <AdContainer>
          <AdUnit data-ad-slot='7707469085' />
        </AdContainer>
        <section>
          <SubjectResourcesClient
            allResources={allResources}
            courseSlug={courseSlug}
            streamSlug={streamSlug}
            yearSlug={yearSlug}
            subjectSlug={subjectSlug}
          />
        </section>
        <AdContainer>
          <AdUnit data-ad-slot='7707469085' />
        </AdContainer>
      </main>
    );
  } catch (error) {
    if (error?.digest?.startsWith('NEXT_')) {
      throw error;
    }
    console.error('❌ [Subject Page] Unexpected error:', error);
    throw error;
  }
}
export const dynamic = 'force-static';
export const dynamicParams = true;
export const revalidate = 86400; // 24 hours ISR