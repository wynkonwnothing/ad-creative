const { ref, computed, watch, onUnmounted } = Vue;
import { api } from "../lib/api.js";
import { toast } from "../lib/store.js";
import { Icon } from "./Icons.js";

export const UploadModal = {
  components: { Icon },
  props: { open: Boolean },
  emits: ["close", "created"],
  setup(props, { emit }) {
    const file = ref(null);
    const preview = ref("");
    const dragging = ref(false);
    const uploading = ref(false);
    const name = ref("");
    const type = ref("视频");
    const format = ref("9:16");
    const duration = ref(15);
    const copy = ref("");
    const cta = ref("立即下载");
    const tags = ref("");
    const landing = ref("");

    const formats = computed(() => (type.value === "视频" ? ["9:16", "16:9", "1:1"] : ["1:1", "4:5", "16:9"]));
    const canSubmit = computed(() => name.value.trim().length > 0 && !uploading.value);

    watch(
      () => props.open,
      (open) => {
        document.body.style.overflow = open ? "hidden" : "";
        if (open) reset();
      },
      { immediate: true }
    );

    watch(type, (next) => {
      if (!formats.value.includes(format.value)) format.value = formats.value[0];
      if (next === "图片") duration.value = 0;
      else if (!duration.value) duration.value = 15;
    });

    function reset() {
      file.value = null;
      preview.value = "";
      dragging.value = false;
      uploading.value = false;
      name.value = "";
      type.value = "视频";
      format.value = "9:16";
      duration.value = 15;
      copy.value = "";
      cta.value = "立即下载";
      tags.value = "";
      landing.value = "";
    }

    function onKey(event) {
      if (event.key === "Escape" && props.open) emit("close");
    }
    window.addEventListener("keydown", onKey);
    onUnmounted(() => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    });

    function pickFile(inputEvent) {
      const selected = inputEvent.target.files?.[0];
      if (selected) loadFile(selected);
    }

    function onDrop(event) {
      dragging.value = false;
      const selected = event.dataTransfer?.files?.[0];
      if (selected) loadFile(selected);
    }

    function loadFile(selected) {
      if (!selected.type.startsWith("image/")) {
        toast("请上传图片或视频封面（JPG / PNG / WebP）", { tone: "warn" });
        return;
      }
      if (selected.size > 8 * 1024 * 1024) {
        toast("图片不能超过 8MB", { tone: "warn" });
        return;
      }
      file.value = selected;
      const reader = new FileReader();
      reader.onload = () => {
        preview.value = String(reader.result);
      };
      reader.readAsDataURL(selected);
      if (!name.value) name.value = selected.name.replace(/\.[^.]+$/, "");
    }

    async function submit() {
      if (!canSubmit.value) return;
      uploading.value = true;
      try {
        const result = await api.post("/api/creatives", {
          name: name.value.trim(),
          type: type.value,
          format: format.value,
          duration: duration.value,
          copy: copy.value.trim(),
          cta: cta.value.trim(),
          tags: tags.value.split(/[，,]/).map((item) => item.trim()).filter(Boolean),
          landing: landing.value.trim(),
          imageData: preview.value || undefined,
          size: file.value ? `${(file.value.size / 1024 / 1024).toFixed(1)} MB` : "0 MB",
        });
        toast("素材已入库", { detail: `${result.id} · ${result.name} · 待推送` });
        emit("created", result);
        emit("close");
      } catch (err) {
        toast(err.message, { tone: "danger" });
      } finally {
        uploading.value = false;
      }
    }

    return {
      file, preview, dragging, uploading, name, type, format, duration, copy, cta, tags, landing,
      formats, canSubmit, pickFile, onDrop, submit,
    };
  },
  template: `
    <Teleport to="body">
      <div v-if="open" class="overlay overlay--center" @mousedown.self="$emit('close')">
        <section class="modal" style="--modal-w: 640px;" role="dialog" aria-modal="true" aria-label="上传素材">
          <header class="modal__head">
            <div>
              <h2 class="modal__title">上传素材</h2>
              <p class="modal__subtitle">封面与素材信息入库后，可直接选择平台账户推送。当前为 MVP，文件保存在本地服务。</p>
            </div>
            <button class="icon-btn" @click="$emit('close')" aria-label="关闭"><Icon name="x" :size="18" /></button>
          </header>
          <div class="modal__body">
            <label class="upload-drop" :class="{ 'is-dragging': dragging }"
              @dragover.prevent="dragging = true" @dragleave.prevent="dragging = false" @drop.prevent="onDrop">
              <input type="file" accept="image/*" style="display: none;" @change="pickFile" />
              <template v-if="preview">
                <img class="upload-drop__preview" :src="preview" alt="素材预览" />
                <span class="upload-drop__overlay"><Icon name="refresh" :size="12" /> 点击替换</span>
              </template>
              <span v-else class="upload-drop__empty">
                <Icon name="upload" :size="22" />
                <strong>拖拽封面到这里，或点击选择</strong>
                <span>JPG / PNG / WebP · 最大 8MB</span>
              </span>
            </label>

            <div class="upload-form-grid" style="margin-top: 14px;">
              <label class="field" style="grid-column: 1 / -1;">
                <span class="field__label">素材名称 <span class="field__req">*</span></span>
                <input class="input" v-model="name" placeholder="例如：霓虹夜巷_15s" />
              </label>
              <div class="field">
                <span class="field__label">素材类型</span>
                <div class="segmented" style="align-self: flex-start;">
                  <button :class="['segmented__item', { 'is-active': type === '视频' }]" @click="type = '视频'">视频</button>
                  <button :class="['segmented__item', { 'is-active': type === '图片' }]" @click="type = '图片'">图片</button>
                </div>
              </div>
              <label class="field">
                <span class="field__label">版式</span>
                <select class="select__native" v-model="format">
                  <option v-for="item in formats" :key="item" :value="item">{{ item }}</option>
                </select>
              </label>
              <label class="field" v-if="type === '视频'">
                <span class="field__label">时长（秒）</span>
                <input class="input" type="number" min="1" v-model.number="duration" />
              </label>
              <label class="field">
                <span class="field__label">标签（逗号分隔）</span>
                <input class="input" v-model="tags" placeholder="夜景, 剧情钩子, 真人" />
              </label>
              <label class="field" style="grid-column: 1 / -1;">
                <span class="field__label">投放文案</span>
                <input class="input" v-model="copy" placeholder="今晚 8 点，街区只为你亮灯" />
              </label>
              <label class="field">
                <span class="field__label">CTA</span>
                <input class="input" v-model="cta" />
              </label>
              <label class="field">
                <span class="field__label">落地页</span>
                <input class="input" v-model="landing" placeholder="https://" />
              </label>
            </div>
          </div>
          <footer class="modal__foot">
            <button class="btn btn--ghost" @click="$emit('close')">取消</button>
            <button class="btn btn--primary" :disabled="!canSubmit" @click="submit">
              <Icon name="upload" :size="14" />
              <span>{{ uploading ? '入库中…' : '入库并待推送' }}</span>
            </button>
          </footer>
        </section>
      </div>
    </Teleport>
  `,
};
