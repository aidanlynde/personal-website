import { useMemo, useState } from 'react';

type Stage = {
  id: string;
  title: string;
  startingAt: number;
  recommendation: string;
  modules: string[];
};

type Module = {
  id: string;
  title: string;
  price: number;
  kind?: 'monthly' | 'custom';
};

type Complexity = {
  id: string;
  title: string;
  multiplier: number | null;
  description: string;
};

export const stages: Stage[] = [
  {
    id: 'idea',
    title: 'I have an idea but no product',
    startingAt: 500,
    recommendation: 'Discovery Sprint',
    modules: ['discovery', 'prototype-plan'],
  },
  {
    id: 'prototype',
    title: 'I have a prototype, but it is not ready for users',
    startingAt: 1500,
    recommendation: 'Prototype to Production',
    modules: ['mini-audit', 'deployment', 'auth', 'security'],
  },
  {
    id: 'live',
    title: 'I have a live product and need help improving it',
    startingAt: 900,
    recommendation: 'Software Clarity Audit',
    modules: ['audit', 'security', 'payments', 'retainer'],
  },
  {
    id: 'automation',
    title: 'I need an internal tool or automation',
    startingAt: 1800,
    recommendation: 'AI Workflow Automation',
    modules: ['workflow', 'ai', 'dashboard', 'database'],
  },
  {
    id: 'website',
    title: 'I just need a website, landing page, or store',
    startingAt: 500,
    recommendation: 'Website / Launch Presence',
    modules: ['landing', 'business-site', 'brand', 'analytics'],
  },
];

export const modules: Module[] = [
  { id: 'audit', title: 'Product/Technical Audit', price: 900 },
  { id: 'mini-audit', title: 'Mini Audit', price: 300 },
  { id: 'discovery', title: 'Discovery Sprint', price: 500 },
  { id: 'prototype-plan', title: 'Clickable Prototype + Build Plan', price: 1500 },
  { id: 'landing', title: 'Landing Page', price: 500 },
  { id: 'business-site', title: 'Business Website', price: 900 },
  { id: 'auth', title: 'User Authentication System', price: 900 },
  { id: 'database', title: 'Database/API Setup', price: 1200 },
  { id: 'deployment', title: 'Production Deployment', price: 600 },
  { id: 'app-store', title: 'App Store / Google Play Launch', price: 900 },
  { id: 'payments', title: 'Payment Integration', price: 1500 },
  { id: 'security', title: 'Security Readiness Review', price: 1200 },
  { id: 'ai', title: 'AI Automation / Chatbot', price: 1800 },
  { id: 'dashboard', title: 'Admin Dashboard', price: 1500 },
  { id: 'mobile-mvp', title: 'Mobile App MVP', price: 7000 },
  { id: 'web-mvp', title: 'Web App MVP', price: 4500 },
  { id: 'workflow', title: 'Workflow Audit', price: 900 },
  { id: 'facilities', title: 'Facilities / Workplace Tech Automation', price: 3000 },
  { id: 'brand', title: 'Design / Brand / Product Experience', price: 500 },
  { id: 'analytics', title: 'Analytics / Launch Measurement', price: 500 },
  { id: 'retainer', title: 'Ongoing Technical Retainer', price: 600, kind: 'monthly' },
  { id: 'media', title: 'Marketing / Media Partner Referral', price: 0, kind: 'custom' },
];

export const complexities: Complexity[] = [
  {
    id: 'simple',
    title: 'Simple',
    multiplier: 1,
    description: 'Small website, landing page, store setup, basic deployment, or basic auth.',
  },
  {
    id: 'moderate',
    title: 'Moderate',
    multiplier: 1.75,
    description: 'Web app, payment integration, user accounts, dashboard, database, or admin tools.',
  },
  {
    id: 'complex',
    title: 'Complex',
    multiplier: 2.5,
    description:
      'Mobile app, marketplace, payment splitting, AI features, sensitive data, or several integrations.',
  },
  {
    id: 'regulated',
    title: 'High-risk / regulated',
    multiplier: null,
    description: 'Fintech, health data, legal data, compliance-sensitive work, or heavy security requirements.',
  },
];

export const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);

export function useEstimate() {
  const [stageId, setStageId] = useState(stages[1].id);
  const [complexityId, setComplexityId] = useState(complexities[1].id);
  const [selectedModuleIds, setSelectedModuleIds] = useState<string[]>(stages[1].modules);
  const [clientName, setClientName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [notes, setNotes] = useState('');

  const selectedStage = stages.find((stage) => stage.id === stageId) ?? stages[1];
  const selectedComplexity = complexities.find((complexity) => complexity.id === complexityId) ?? complexities[1];

  const selectedModules = useMemo(
    () => modules.filter((module) => selectedModuleIds.includes(module.id)),
    [selectedModuleIds],
  );

  const oneTimeBase = selectedModules
    .filter((module) => !module.kind)
    .reduce((sum, module) => sum + module.price, 0);
  const monthlyBase = selectedModules
    .filter((module) => module.kind === 'monthly')
    .reduce((sum, module) => sum + module.price, 0);
  const hasCustom =
    selectedModules.some((module) => module.kind === 'custom') || selectedComplexity.multiplier === null;
  const multiplier = selectedComplexity.multiplier ?? 1;
  const estimatedLow = Math.max(selectedStage.startingAt, Math.round(oneTimeBase * multiplier));
  const estimatedHigh = Math.round(estimatedLow * 1.45);

  const setStage = (nextStageId: string) => {
    const nextStage = stages.find((stage) => stage.id === nextStageId) ?? stages[1];
    setStageId(nextStage.id);
    setSelectedModuleIds(nextStage.modules);
  };

  const toggleModule = (moduleId: string) => {
    setSelectedModuleIds((current) =>
      current.includes(moduleId) ? current.filter((id) => id !== moduleId) : [...current, moduleId],
    );
  };

  return {
    stageId,
    complexityId,
    setComplexityId,
    selectedModuleIds,
    clientName,
    setClientName,
    projectName,
    setProjectName,
    notes,
    setNotes,
    selectedStage,
    selectedComplexity,
    selectedModules,
    monthlyBase,
    hasCustom,
    estimatedLow,
    estimatedHigh,
    setStage,
    toggleModule,
  };
}
