<script lang="ts">
  import { APP_EDITION, APP_NAME } from '../season';
</script>

<span class="wordmark" lang="en"><span class="name">{APP_NAME}</span> <span class="edition">{APP_EDITION}</span></span>

<style>
  .wordmark {
    font-family: Inter, var(--font-ui);
    font-synthesis: none;
    line-height: 1;
    text-transform: lowercase;
    white-space: nowrap;
  }

  .name {
    font-weight: 900;
    letter-spacing: -0.055em;
    word-spacing: -0.12em;
  }

  .edition {
    font-weight: 500;
    letter-spacing: -0.03em;
    opacity: 0.58;
  }
</style>
