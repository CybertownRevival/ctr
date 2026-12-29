<template>
  <div class="p-4 text-center">
    <div v-if="status" class="flex flex-wrap justify-center">
      <div v-for="game in games" :key="game.mode" class="m-3">
        <h1 class="font-bold mb-1">{{ game.label }}</h1>
        <div class="score-panel">
          <span class="score blue" :style="fit(status[game.mode].blue)">
            <span class="sr-only">Blue Team</span>
            {{ status[game.mode].blue }}
          </span>
          <span class="score red" :style="fit(status[game.mode].red)">
            <span class="sr-only">Red Team</span>
            {{ status[game.mode].red }}
          </span>
        </div>
        <p v-if="status.staff" class="mt-2">
          <button v-if="confirming !== game.mode" class="btn-ui" @click="confirming = game.mode">
            Reset Score
          </button>
          <template v-else>
            <button class="btn-ui" @click="reset(game.mode)">Yes, reset</button>
            <button class="btn-ui" @click="confirming = ''">Keep</button>
          </template>
        </p>
      </div>
    </div>

    <form v-if="status && status.staff" @submit.prevent="savePasswords">
      <h2 class="font-bold mt-6">Private match passwords</h2>
      <p>
        {{ status.matchOpen
          ? "Passwords are set. Saving new ones replaces them."
          : "Nobody can enter the private match until you set passwords." }}
      </p>
      <p class="my-2">
        <label>Red <input class="input-text" v-model="red" autocomplete="off" /></label>
      </p>
      <p class="my-2">
        <label>Blue <input class="input-text" v-model="blue" autocomplete="off" /></label>
      </p>
      <button class="btn-ui" type="submit">Set Passwords</button>
    </form>
    <p class="my-3">{{ message }}</p>
  </div>
</template>

<script lang="ts">
import Vue from "vue";

export default Vue.extend({
  name: "OutlandsScore",
  data: () => {
    return {
      status: null,
      confirming: "",
      red: "",
      blue: "",
      message: "",
      games: [
        { mode: "free", label: "Free play" },
        { mode: "match", label: "Private match" },
      ],
    };
  },
  methods: {
    /** Shrinks long scores so they stay inside the panel's green windows. */
    fit(score: number): { fontSize: string } {
      return { fontSize: `${Math.min(17, Math.floor(70 / String(score).length))}px` };
    },
    async load(): Promise<void> {
      this.status = (await this.$http.get("/outlands/status")).data;
    },
    async send(endpoint: string, data: any, done: string): Promise<void> {
      try {
        await this.$http.post(endpoint, data);
        await this.load();
        this.message = done;
      } catch (error) {
        this.message = error.response?.data?.error || "That did not work. Please try again.";
      }
    },
    async reset(mode: string): Promise<void> {
      this.confirming = "";
      await this.send(`/outlands/score/${mode}/reset`, {}, "The score is back to zero.");
    },
    async savePasswords(): Promise<void> {
      await this.send("/outlands/passwords", { red: this.red, blue: this.blue },
        "The new passwords are set.");
    },
  },
  async mounted() {
    try {
      await this.load();
    } catch (error) {
      this.message = "The score is not available right now.";
    }
  },
});
</script>

<style scoped>
/* score.jpg is the original panel, the scores sit in its two green windows */
.score-panel {
  position: relative;
  width: 300px;
  height: 150px;
  background: url("/assets/worlds/ne_game/html/score.jpg") no-repeat;
}
.score {
  position: absolute;
  left: 215px;
  width: 47px;
  height: 19px;
  line-height: 19px;
  color: #000;
  font-family: Arial, sans-serif;
  font-weight: bold;
  text-align: center;
}
.score.blue { top: 46px; }
.score.red { top: 73px; }
</style>
