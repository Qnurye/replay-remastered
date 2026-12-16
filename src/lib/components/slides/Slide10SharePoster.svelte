<script lang="ts">
  import type { ReplayReport } from '../../types';

  interface Props {
    report: ReplayReport;
    onRestart?: () => void;
    onBackToLanding?: () => void;
  }

  let { report }: Props = $props();
</script>

<section class="poster-stub">
  <h2>{report.year}</h2>
</section>
