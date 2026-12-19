"use strict";

(function (global) {
  const dayMs = 24 * 60 * 60 * 1000;
  const utcDay = value => Date.parse(`${value}T00:00:00Z`);

  global.calculateWritingMetrics = function calculateWritingMetrics(entries, year) {
    const daily = new Map(), projectTotals = new Map(), months = Array(12).fill(0);
    let words = 0;
    const yearStart = Date.UTC(year, 0, 1);
    const yearEnd = Date.UTC(year + 1, 0, 1) - dayMs;

    for (const entry of entries) {
      const start = utcDay(entry.date);
      const end = utcDay(entry.endDate || entry.date);
      const periodDays = Math.floor((end - start) / dayMs) + 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || periodDays < 1) continue;

      const firstDay = Math.max(start, yearStart);
      const lastDay = Math.min(end, yearEnd);
      if (firstDay > lastDay) continue;

      const wordsPerDay = entry.words / periodDays;
      for (let time = firstDay; time <= lastDay; time += dayMs) {
        const date = new Date(time).toISOString().slice(0, 10);
        const amount = (daily.get(date) || 0) + wordsPerDay;
        daily.set(date, amount);
        words += wordsPerDay;
        months[new Date(time).getUTCMonth()] += wordsPerDay;
        if (entry.project) {
          const key = entry.project.toLocaleLowerCase("de-DE");
          const project = projectTotals.get(key) || { name: entry.project, words: 0 };
          project.words += wordsPerDay;
          projectTotals.set(key, project);
        }
      }
    }

    const projects = [...projectTotals.values()].sort((a, b) => b.words - a.words);
    return {
      words,
      days: daily.size,
      months,
      projects,
      bestDay: Math.max(0, ...daily.values()),
      topMonth: months.indexOf(Math.max(...months)),
      entries: entries.length
    };
  };
})(globalThis);
