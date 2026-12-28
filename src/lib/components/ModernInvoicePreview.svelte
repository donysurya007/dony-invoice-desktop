<script lang="ts">
  import type { CompanySettings, DocumentDraft } from '$lib/types';
  import { layoutModernInvoice, modernPage, type Measure } from '$lib/utils/modern-invoice';

  export let company: CompanySettings;
  export let document: DocumentDraft;

  const context = window.document.createElement('canvas').getContext('2d');
  const measure: Measure = (value, size, bold) => {
    if (!context) return value.length * size * 0.55;
    context.font = `${bold ? 700 : 400} ${size}px Helvetica, Arial, sans-serif`;

    return context.measureText(value).width;
  };

  const anchors = { left: 'start', center: 'middle', right: 'end' };

  $: pages = layoutModernInvoice(document, company, measure);
</script>

<div class="document-preview-pages">
  {#each pages as primitives}
    <svg class="modern-paper" viewBox={`0 0 ${modernPage.width} ${modernPage.height}`} width={modernPage.width} height={modernPage.height}>
      {#each primitives as item}
        {#if item.type === 'rect'}
          <rect x={item.x} y={item.y} width={item.width} height={item.height} fill={item.color} />
        {:else}
          <text x={item.x} y={item.y} font-size={item.size} font-weight={item.bold ? 700 : 400} fill={item.color} text-anchor={anchors[item.align]} letter-spacing={item.spacing}>{item.text}</text>
        {/if}
      {/each}
    </svg>
  {/each}
</div>
