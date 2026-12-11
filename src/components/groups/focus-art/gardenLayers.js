// 꽃피는 언덕의 풀·꽃밭은 <use> 도형이 800개가 넘는다. 그대로 화면에 끼우면 화면이 바뀔 때마다(글자 한 번 칠 때도)
// 브라우저가 전부 다시 정리해 채팅 입력이 밀린다. 움직이지 않는 이 부분만 묶음(풀, 꽃밭 5곳)마다 그림 한 장(<image>)으로
// 바꿔 끼운다. 그림 원본은 garden.svg 하나다.

/** garden.svg 마크업에서 풀·꽃밭을 그림으로 바꾼 마크업을 돌려준다. 꽃밭 그림은 원래의 class·style(--lit)로 나타난다. */
export function flattenGarden(markup) {
  const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
  const xml = new XMLSerializer();
  // 그림 안에서는 바깥 <defs>를 못 쓰므로 그림마다 함께 넣는다. 아래쪽 소품(garden-prop.svg)이 쓰는 바깥 <defs>는 그대로 둔다.
  const defs = xml.serializeToString(svg.querySelector('defs'));
  const picture = (nodes) => {
    const source = `<svg xmlns="${svg.namespaceURI}" viewBox="0 0 1200 600" width="1200" height="600">${defs}${nodes.map((node) => xml.serializeToString(node)).join('')}</svg>`;
    const image = svg.ownerDocument.createElementNS(svg.namespaceURI, 'image');
    image.setAttribute('width', '1200');
    image.setAttribute('height', '600');
    image.setAttribute('href', `data:image/svg+xml,${encodeURIComponent(source)}`);
    return image;
  };
  const bank = svg.querySelector('[clip-path="url(#meadow-banks)"]');
  const parts = [...bank.children];
  const fields = parts.filter((node) => node.classList.contains('meadow-field'));
  bank.replaceChildren(picture(parts.filter((node) => !fields.includes(node))), ...fields.map((field) => {
    const image = picture([field]);
    image.setAttribute('class', field.getAttribute('class'));
    image.setAttribute('style', field.getAttribute('style'));
    return image;
  }));
  return xml.serializeToString(svg);
}
