"use strict";

(function (global) {
  const dayMs = 24 * 60 * 60 * 1000;
  const utcDay = value => Date.parse(`${value}T00:00:00Z`);

  function calculate(entries, year, wrapped) {
    const activeDays = new Set(), dailyWords = new Map(), projectTotals = new Map(), months = Array(12).fill(0);
    let words = 0;
    const yearStart = Date.UTC(year, 0, 1);
    const yearEnd = Date.UTC(year + 1, 0, 1) - dayMs;

    for (const entry of entries) {
      const start = utcDay(entry.date);
      const end = utcDay(entry.endDate || entry.date);
      const periodDays = Math.floor((end - start) / dayMs) + 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || periodDays < 1) continue;

      const firstDay = Math.max(start, yearStart);
      const lastDay = Math.min(end, yearEnd);
      if (firstDay > lastDay) continue;

      const perDay = entry.words / periodDays;
      for (let time = firstDay; time <= lastDay; time += dayMs) {
        const date = new Date(time).toISOString().slice(0, 10);
        activeDays.add(date);
        if (wrapped) continue;
        const amount = (dailyWords.get(date) || 0) + perDay;
        dailyWords.set(date, amount);
        words += perDay;
        months[new Date(time).getUTCMonth()] += perDay;
        if (entry.project) {
          const key = entry.project.toLocaleLowerCase("de-DE");
          const project = projectTotals.get(key) || { name: entry.project, words: 0 };
          project.words += perDay;
          projectTotals.set(key, project);
        }
      }
      if (wrapped && end >= yearStart && end <= yearEnd) {
        // Wrapped assigns session words to the end date, but the calendar-day
        // count still reflects every covered day in the selected year.
        words += entry.words;
        months[new Date(end).getUTCMonth()] += entry.words;
        if (entry.project) {
          const key = entry.project.toLocaleLowerCase("de-DE");
          const project = projectTotals.get(key) || { name: entry.project, words: 0 };
          project.words += entry.words;
          projectTotals.set(key, project);
        }
        if (start === end) {
          const date = new Date(end).toISOString().slice(0, 10);
          dailyWords.set(date, (dailyWords.get(date) || 0) + entry.words);
        }
      }
    }

    const projects = [...projectTotals.values()].sort((a, b) => b.words - a.words);
    return {
      words,
      days: activeDays.size,
      months,
      projects,
      bestDay: Math.max(0, ...dailyWords.values()),
      topMonth: months.indexOf(Math.max(...months)),
      entries: entries.length
    };
  }

  global.calculateWritingMetrics = function calculateWritingMetrics(entries, year) {
    return calculate(entries, year, false);
  };
  global.calculateWrappedWritingMetrics = function calculateWrappedWritingMetrics(entries, year) {
    return calculate(entries, year, true);
  };
})(globalThis);
