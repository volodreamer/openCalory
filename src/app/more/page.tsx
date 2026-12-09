'use client';

import { MfTitleBar, MF_TITLE_CLASS } from '@/components/shell/mf-title-bar';
import React from 'react';
import { ChefHat, Database, Ruler, Settings, TrendingUp } from 'lucide-react';
import { AppShell } from '@/components/shell/app-shell';
import { PageStagger, StaggerItem } from '@/components/motion/motion-primitives';
import { MfRowLink, MfSectionHeader } from '@/components/dashboard/mf/mf-cards';

/** MacroFactor-style "More" tab: a simple list of the app's other areas. */
export default function MorePage() {
  return (
    <AppShell>
      <PageStagger className="flex flex-col gap-8 px-4 sm:px-6 lg:px-8 pb-8">
        <StaggerItem>
          <div className="mf-hero-band -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 pt-0 sm:pt-6 pb-5">
            <MfTitleBar title={<h1 className={MF_TITLE_CLASS}>More</h1>} />
          </div>
        </StaggerItem>

        <StaggerItem>
          <section aria-labelledby="more-food-heading" className="space-y-3">
            <MfSectionHeader id="more-food-heading" title="Food" />
            <MfRowLink icon={ChefHat} label="Recipes" sublabel="Build and log your own recipes" href="/recipes" />
            <MfRowLink icon={Database} label="Nutrition Data Manager" sublabel="Food database, import and backups" href="/settings" />
          </section>
        </StaggerItem>

        <StaggerItem>
          <section aria-labelledby="more-insights-heading" className="space-y-3">
            <MfSectionHeader id="more-insights-heading" title="Insights" />
            <MfRowLink icon={Ruler} label="Body Metrics" sublabel="Body fat, waist and other measurements" href="/body" />
            <MfRowLink icon={TrendingUp} label="Trends & Check-ins" sublabel="Weight, expenditure and weekly targets" href="/trends" />
          </section>
        </StaggerItem>

        <StaggerItem>
          <section aria-labelledby="more-app-heading" className="space-y-3">
            <MfSectionHeader id="more-app-heading" title="App" />
            <MfRowLink icon={Settings} label="Settings" sublabel="Targets, sync, AI and appearance" href="/settings" />
          </section>
        </StaggerItem>
      </PageStagger>
    </AppShell>
  );
}
