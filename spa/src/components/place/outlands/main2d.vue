<template>
  <div class="h-full overflow-y-auto bg-black text-center p-4">
    <img class="mx-auto" :src="`${images}/outlands.jpg`" alt="Outlands" />

    <p v-if="notice" class="text-red-500 font-bold my-3">{{ notice }}</p>

    <p class="my-3">
      Red against Blue. Nobody gets hurt here: a hit only beams you back to your base.
    </p>

    <div>
      <p class="my-3">
        <label>
          <input type="radio" value="free" v-model="mode" />
          Free play
        </label>
        <label class="ml-4">
          <input type="radio" value="match" v-model="mode" />
          Private match
        </label>
      </p>

      <p v-if="mode === 'match'" class="my-3">
        <input
          type="password"
          class="input-text"
          v-model="password"
          placeholder="Team password"
          autocomplete="off"
        />
        <br />
        Your password decides your team. Pick either figure.
      </p>

      <p class="my-3">Choose your player to enter.</p>
      <button
        v-for="player in availablePlayers"
        :key="player.image"
        :disabled="busy"
        :title="player.label"
        @click="enter(player.team, player.body)"
      >
        <img
          class="inline"
          width="100"
          height="180"
          :src="`${images}/${player.image}.jpg`"
          :alt="player.label"
        />
      </button>

      <p v-if="error" class="text-red-500 my-3">{{ error }}</p>
    </div>

    <div class="max-w-xl mx-auto text-left">
      <h2 class="font-bold mt-6">Controls</h2>
      <ul class="list-disc ml-6">
        <li>Arrow keys: move</li>
        <li><b>D</b>: fire</li>
        <li><b>W</b>: next weapon</li>
        <li><b>A</b> held down, while dragging the mouse: look around and aim uphill</li>
      </ul>
      <p>If the keys stop working, click the 3D view once.</p>

      <h2 class="font-bold mt-6">Weapons</h2>
      <table>
        <tr v-for="weapon in weapons" :key="weapon.name">
          <td class="p-2 text-center" style="width: 100px">
            <img class="inline" :src="`${images}/${weapon.image}.jpg`" :alt="weapon.name" />
          </td>
          <td class="p-2"><b>{{ weapon.name }}</b>, {{ weapon.ammo }}. {{ weapon.text }}</td>
        </tr>
      </table>
      <p>
        Out of ammo? The pictures show what each weapon's refill looks like. Walk over one at a
        base.
      </p>

      <h2 class="font-bold mt-6">Cannons</h2>
      <img :src="`${images}/turret_noman.jpg`" alt="Base cannon" />
      <p>
        Click a cannon when you are close to it to climb in. Drag the mouse to aim, <b>D</b> fires
        and <b>A</b> levels the cannon. Click EXIT to climb out.
      </p>

      <h2 class="font-bold mt-6">Scoring</h2>
      <p>
        Every opponent you beam out is a point for your team. You cannot be hit for 10 seconds
        after you arrive.
      </p>
    </div>
  </div>
</template>

<script lang="ts">
import Vue from "vue";

export default Vue.extend({
  name: "OutlandsMain2d",
  props: {
    notice: { type: String, default: "" },
  },
  data: () => {
    return {
      images: "/assets/worlds/ne_game/html",
      mode: "free",
      password: "",
      staff: false,
      busy: false,
      error: "",
      pingIntervalId: null,
      players: [
        { team: "red", body: "m", image: "redm", label: "Red Team, man" },
        { team: "red", body: "f", image: "redf", label: "Red Team, woman" },
        { team: "gm", body: "m", image: "gm", label: "Game Master" },
        { team: "blue", body: "m", image: "bluem", label: "Blue Team, man" },
        { team: "blue", body: "f", image: "bluef", label: "Blue Team, woman" },
      ],
      weapons: [
        {
          name: "Beamer",
          image: "beamer",
          ammo: "100 shots",
          text: "Beams out the opponent in your sights.",
        },
        {
          name: "Repulsor",
          image: "repulsor",
          ammo: "7 shots",
          text: "Throws back opponents in front of you.",
        },
        {
          name: "AaPD2000",
          image: "aapd",
          ammo: "4 shots",
          text: "A stink bomb. Its cloud hangs for 10 seconds and beams out any opponent "
            + "within 10 meters, including those who walk in later.",
        },
      ],
    };
  },
  computed: {
    /** Only Outlands staff can pick the Game Master. */
    availablePlayers(): { team: string; body: string; image: string; label: string }[] {
      return this.players.filter((player) => player.team !== "gm" || this.staff);
    },
  },
  methods: {
    /** This page has no chat, which is what normally records where a member is. */
    async startPresence(): Promise<void> {
      this.pingIntervalId = setInterval(() => {
        this.$http.post("/member/ping").catch(console.error);
      }, 5 * 60 * 1000);
      try {
        await this.$http.post("/member/joined", {
          place_id: this.$store.data.place.id,
          is_3d: this.$store.data.view3d ? 1 : 0,
        });
      } catch (error) {
        console.error(error);
      }
    },
    enter(team: string, body: string): void {
      this.error = "";
      this.busy = true;
      this.$socket.emit("OUTLANDS:ENTER", {
        token: this.$store.data.user.token,
        placeId: this.$store.data.place.id,
        mode: this.mode,
        password: this.mode === "match" ? this.password : undefined,
        team,
        body,
      }, (answer) => {
        this.busy = false;
        if (answer.error) this.error = answer.error;
        else this.$emit("enter-outlands", answer);
      });
    },
  },
  async mounted() {
    this.startPresence();
    try {
      const response = await this.$http.get("/outlands/status");
      this.staff = response.data.staff;
    } catch (error) {
      this.staff = false;
    }
  },
  beforeDestroy() {
    clearInterval(this.pingIntervalId);
  },
});
</script>
