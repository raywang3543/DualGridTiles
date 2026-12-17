'use strict';

{
  const paths = {
    pointer: 'M4 3l16 9-7 1-3 7z',
    tree: 'M12 2 5 12h3l-5 6h18l-5-6h3zM12 18v4',
    spray:
      'M3 13a1 1 0 1 0 .1 0M9 8a1 1 0 1 0 .1 0M16 4a1 1 0 1 0 .1 0M19 13a1 1 0 1 0 .1 0M12 16a1 1 0 1 0 .1 0M6 20a1 1 0 1 0 .1 0M19 21a1 1 0 1 0 .1 0',
    up: 'm6 15 6-6 6 6',
    left: 'm15 6-6 6 6 6',
    right: 'm9 6 6 6-6 6',
    eye: 'M2 12q10-15 20 0-10 15-20 0ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    hidden: 'M3 3l18 18M4 9l-2 3q5 8 13 7M9 5q8-1 13 7l-2 3',
    lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
    unlock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0',

    copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
    paste: 'M8 5H4v16h16V5h-4M8 3h8v5H8zM8 13h8m-8 4h6',
    rotate: 'M21 4v6h-6m6 0a9 9 0 1 0-1 7',
    flip: 'M12 2v20M8 5v14H2zM16 5v14h6z',
    pen: 'm4 15 12-12q1-1 2 0l3 3q1 1 0 2L9 20l-6 1 1-6ZM14 5l5 5M4 15l5 5',
    map: 'm2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17M15 5v17',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    new: 'M6 2h8l5 5v14H5V2zM14 2v6h5m-10 6h6m-3-3v6',
    folder: 'M2 18V5q0-2 2-2h5l3 3h8q2 0 2 2v2H6l-3 9m-1-1q0 2 2 2h15l3-10',
    save: 'M3 4q0-1 1-1h12l5 5v12q0 1-1 1H4q-1 0-1-1zM7 3v6h9V3M7 21v-8h10v8',
    package: 'M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5M12 12v10M7 4.5l10 5V14',
    download: 'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
    down: 'm6 9 6 6 6-6',
    image: 'M3 3h18v18H3zM3 18l6-6 4 4 3-3 5 5M14 8a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
    table: 'M3 3h18v18H3zM3 9h18M3 15h18M9 9v12M15 9v12',
    nodes: 'M3 3h5v5H3zM16 3h5v5h-5zM3 16h5v5H3zM16 16h5v5h-5zM8 5h8M5 8v8M19 8v8M8 19h8',
    erase: 'm3 13 10-10q1-1 2 0l6 6q1 1 0 2L11 21H9l-6-6q-1-1 0-2ZM7 9l8 8m-4 4h10',
    fill: 'm3 11 8-8 8 8-9 9-7-7q-1-1 0-2ZM5 2l7 7M3 12h15m2 3q-4 6 0 6t0-6Z',
    rect: 'M8 3h8M8 21h8M3 8v8M21 8v8M1.8 1.8h4v4h-4zM18.2 1.8h4v4h-4zM1.8 18.2h4v4h-4zM18.2 18.2h4v4h-4z',
    pick: 'M11 6l7 7m-5-5 4-5q4-2 4 3l-5 5M11.5 7.5 4 15l-1 6 6-1 7.5-7.5',
    scan: 'M3 9V5q0-2 2-2h4m6 0h4q2 0 2 2v4M3 15v4q0 2 2 2h4m6 0h4q2 0 2-2v-4M8 8h8v8H8z',
    hand: 'M8 13V5a1.6 1.6 0 0 1 3.2 0v6-7.5a1.6 1.6 0 0 1 3.2 0V11 5a1.6 1.6 0 0 1 3.2 0v7-4a1.6 1.6 0 0 1 3.2 0v7q0 7-8 7-4 0-6-3l-4-6c-1.5-2.5 1-4 3-2l2.2 2',
    undo: 'm9 5-6 6 6 6M3 11h11q7 0 7 8',
    redo: 'm15 5 6 6-6 6m6-6H10q-7 0-7 8',
    help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3v.2',
    minus: 'M5 12h14',
    plus: 'M5 12h14M12 5v14',
    fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
    trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
    layers: 'm2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
    arrow: 'M3 12h18m-6-6 6 6-6 6',
    upload: 'M12 15V3m-5 5 5-5 5 5M3 15v5h18v-5',
    x: 'M5 5l14 14M19 5 5 19',
  };
  function icon(el) {
    el.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + paths[el.dataset.icon] + '"/></svg>';
  }
  window.makeIcon = (name) => {
    const el = document.createElement('i');
    el.dataset.icon = name;
    icon(el);
    return el;
  };
  document.querySelectorAll('[data-icon]').forEach(icon);
  for (const b of document.querySelectorAll('button[title]')) b.setAttribute('aria-label', b.title);
}
