// The last screen: the saucer has gone, and the alien says thanks.

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

// What the alien takes home, as short lines.
export function memories({ found, total, pints, dishes, songs }) {
  const list = [];
  list.push(found >= total
    ? `All ${total} sights seen. Nothing left unscanned.`
    : `${found} of ${total} sights seen. The rest are a reason to come back.`);
  if (pints > 0) list.push(`${plural(pints, 'pint', 'pints')} of stout in the Curragower, fully analysed.`);
  if (dishes > 0) list.push(`${plural(dishes, 'plate', 'plates')} of pub food. Both stomachs say thanks.`);
  if (songs > 0) list.push(`${plural(songs, 'song', 'songs')} sung with the whole pub, every clap in place.`);
  if (pints === 0 && dishes === 0 && songs === 0) {
    list.push('Never made it to the Curragower. Next time, the first stop is the pub.');
  }
  list.push('Rain: plenty. Welcome: more.');
  return list;
}

export function farewellText({ pints, dishes, songs }) {
  return pints + dishes + songs > 0
    ? 'For the castle, the rain, the talk on every corner \u2014 and the pub. Above all, the pub.'
    : 'For the castle, the rain and the talk on every corner.';
}

export function createFarewell(element) {
  const text = document.getElementById('farewell-text');
  const list = document.getElementById('farewell-list');
  const again = document.getElementById('again-button');
  let shown = false;
  again.addEventListener('click', () => {
    window.location.href = window.location.pathname;
  });

  return {
    get shown() { return shown; },
    show(stats) {
      if (shown) return;
      shown = true;
      text.textContent = farewellText(stats);
      list.replaceChildren(...memories(stats).map(line => {
        const item = document.createElement('li');
        item.textContent = line;
        return item;
      }));
      element.hidden = false;
      again.focus();
    }
  };
}
