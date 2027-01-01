import { AdaptiveTriggerMode } from './constants.mjs';

function clamp01( value ) {

	return Number.isFinite( value ) ? Math.max( 0, Math.min( 1, value ) ) : 0;

}

function quantizeZone( position ) {

	return Math.round( clamp01( position ) * 9 );

}

function quantizeStrength( strength ) {

	return Math.round( clamp01( strength ) * 8 );

}

/**
 * Pure encoder turning a DualSense AdaptiveTriggerEffect specification into the exact 11-byte hardware register block.
 * @param {import('../index.d.ts').AdaptiveTriggerEffectSpec | Uint8Array} spec - Structured effect or raw 11-byte register block.
 * @returns {Uint8Array} Exact 11-byte DualSense adaptive trigger payload.
 */
export function encodeAdaptiveTriggerBytes( spec ) {

	const out = new Uint8Array( 11 );
	if ( spec instanceof Uint8Array ) {

		out.set( spec.subarray( 0, 11 ) );
		return out;

	}

	if ( ! spec || typeof spec !== 'object' ) {

		out[ 0 ] = 0x05;
		return out;

	}

	if ( spec.mode === AdaptiveTriggerMode.RAW && spec.rawBytes ) {

		out.set( spec.rawBytes.slice( 0, 11 ) );
		return out;

	}

	switch ( spec.mode ) {

		case AdaptiveTriggerMode.FEEDBACK: {

			const startZone = quantizeZone( spec.startPosition ?? 0 );
			const force = quantizeStrength( spec.strength ?? 0 );
			if ( force === 0 ) {

				out[ 0 ] = 0x05;
				return out;

			}

			out[ 0 ] = 0x21;
			let zones = 0;
			let packed = 0;
			for ( let z = startZone; z < 10; z ++ ) {

				zones |= 1 << z;
				packed |= ( ( force - 1 ) & 7 ) << ( 3 * z );

			}

			out[ 1 ] = zones & 0xff;
			out[ 2 ] = ( zones >> 8 ) & 0xff;
			out[ 3 ] = packed & 0xff;
			out[ 4 ] = ( packed >> 8 ) & 0xff;
			out[ 5 ] = ( packed >> 16 ) & 0xff;
			out[ 6 ] = ( packed >> 24 ) & 0xff;
			return out;

		}

		case AdaptiveTriggerMode.WEAPON: {

			const start = Math.max( 2, Math.min( 7, quantizeZone( spec.startPosition ?? 0.25 ) ) );
			const end = Math.max( start + 1, Math.min( 8, quantizeZone( spec.endPosition ?? 0.65 ) ) );
			const force = quantizeStrength( spec.strength ?? 0 );
			if ( force === 0 ) {

				out[ 0 ] = 0x05;
				return out;

			}

			const mask = ( 1 << start ) | ( 1 << end );
			out[ 0 ] = 0x25;
			out[ 1 ] = mask & 0xff;
			out[ 2 ] = ( mask >> 8 ) & 0xff;
			out[ 3 ] = force - 1;
			return out;

		}

		case AdaptiveTriggerMode.VIBRATION: {

			const startZone = quantizeZone( spec.startPosition ?? 0 );
			const amp = quantizeStrength( spec.strength ?? 0 );
			const freq = Math.max( 0, Math.min( 255, Math.round( spec.frequencyHz ?? 0 ) ) );
			if ( amp === 0 || freq === 0 ) {

				out[ 0 ] = 0x05;
				return out;

			}

			out[ 0 ] = 0x26;
			let zones = 0;
			let packed = 0;
			for ( let z = startZone; z < 10; z ++ ) {

				zones |= 1 << z;
				packed |= ( ( amp - 1 ) & 7 ) << ( 3 * z );

			}

			out[ 1 ] = zones & 0xff;
			out[ 2 ] = ( zones >> 8 ) & 0xff;
			out[ 3 ] = packed & 0xff;
			out[ 4 ] = ( packed >> 8 ) & 0xff;
			out[ 5 ] = ( packed >> 16 ) & 0xff;
			out[ 6 ] = ( packed >> 24 ) & 0xff;
			out[ 9 ] = freq;
			return out;

		}

		case AdaptiveTriggerMode.SLOPE_FEEDBACK: {

			const start = Math.max( 0, Math.min( 8, quantizeZone( spec.startPosition ?? 0 ) ) );
			const end = Math.max( start + 1, Math.min( 9, quantizeZone( spec.endPosition ?? 1 ) ) );
			const f0 = Math.max( 1, quantizeStrength( spec.startStrength ?? 0.25 ) );
			const f1 = Math.max( 1, quantizeStrength( spec.endStrength ?? 1 ) );
			out[ 0 ] = 0x21;
			let zones = 0;
			let packed = 0;
			for ( let z = start; z <= end; z ++ ) {

				const t = ( z - start ) / ( end - start );
				const f = Math.max( 0, Math.min( 7, Math.round( f0 + t * ( f1 - f0 ) ) - 1 ) );
				zones |= 1 << z;
				packed |= f << ( 3 * z );

			}

			out[ 1 ] = zones & 0xff;
			out[ 2 ] = ( zones >> 8 ) & 0xff;
			out[ 3 ] = packed & 0xff;
			out[ 4 ] = ( packed >> 8 ) & 0xff;
			out[ 5 ] = ( packed >> 16 ) & 0xff;
			out[ 6 ] = ( packed >> 24 ) & 0xff;
			return out;

		}

		case AdaptiveTriggerMode.MULTI_POSITION_FEEDBACK:
		case AdaptiveTriggerMode.MULTI_POSITION_VIBRATION: {

			const isVib = spec.mode === AdaptiveTriggerMode.MULTI_POSITION_VIBRATION;
			const freq = Math.max( 0, Math.min( 255, Math.round( spec.frequencyHz ?? 0 ) ) );
			if ( isVib && freq === 0 ) {

				out[ 0 ] = 0x05;
				return out;

			}

			const list = Array.isArray( spec.zoneStrengths ) ? spec.zoneStrengths : [];
			let zones = 0;
			let packed = 0;
			for ( let z = 0; z < 10; z ++ ) {

				const s = Math.max( 0, Math.min( 8, Math.round( list[ z ] ?? 0 ) ) );
				if ( s > 0 ) {

					zones |= 1 << z;
					packed |= ( ( s - 1 ) & 7 ) << ( 3 * z );

				}

			}

			if ( zones === 0 ) {

				out[ 0 ] = 0x05;
				return out;

			}

			out[ 0 ] = isVib ? 0x26 : 0x21;
			out[ 1 ] = zones & 0xff;
			out[ 2 ] = ( zones >> 8 ) & 0xff;
			out[ 3 ] = packed & 0xff;
			out[ 4 ] = ( packed >> 8 ) & 0xff;
			out[ 5 ] = ( packed >> 16 ) & 0xff;
			out[ 6 ] = ( packed >> 24 ) & 0xff;
			if ( isVib ) out[ 9 ] = freq;
			return out;

		}

		default:
			out[ 0 ] = 0x05;
			return out;

	}

}

/**
 * Generates an interleaved 48 kHz stereo Float32 PCM buffer for a sine, triangle, square, or noise tone.
 * @param {import('../index.d.ts').TonePcmOptions} [options] - Synthesis parameters.
 * @returns {Float32Array} Interleaved stereo PCM samples ready for writeHapticsPcm() or writeSpeakerPcm().
 */
export function generateTonePcm( options = {} ) {

	const sampleRate = options.sampleRateHz > 0 ? options.sampleRateHz : 48000;
	const durationMs = Math.max( 1, options.durationMs ?? 120 );
	const frames = Math.max( 1, Math.round( ( durationMs / 1000 ) * sampleRate ) );
	const freq = Math.max( 1, options.frequencyHz ?? 160 );
	const leftGain = Math.max( 0, Math.min( 1, options.leftGain ?? 0.7 ) );
	const rightGain = Math.max( 0, Math.min( 1, options.rightGain ?? 0.7 ) );
	const waveform = options.waveform ?? 'sine';
	const fadeFrames = Math.min( Math.floor( frames / 2 ), Math.round( ( ( options.fadeMs ?? 8 ) / 1000 ) * sampleRate ) );
	const out = new Float32Array( frames * 2 );

	let seed = 0x12345678;
	for ( let i = 0; i < frames; i ++ ) {

		const phase = ( i * freq ) / sampleRate;
		const frac = phase - Math.floor( phase );
		let sample = 0;
		if ( waveform === 'triangle' ) {

			sample = 4 * Math.abs( frac - 0.5 ) - 1;

		} else if ( waveform === 'square' ) {

			sample = frac < 0.5 ? 1 : - 1;

		} else if ( waveform === 'noise' ) {

			seed = ( Math.imul( seed, 1664525 ) + 1013904223 ) >>> 0;
			sample = ( seed / 0x7fffffff ) - 1;

		} else {

			sample = Math.sin( 2 * Math.PI * phase );

		}

		let env = 1;
		if ( fadeFrames > 0 ) {

			if ( i < fadeFrames ) env = i / fadeFrames;
			else if ( i > frames - fadeFrames ) env = ( frames - i ) / fadeFrames;

		}

		out[ i * 2 ] = sample * env * leftGain;
		out[ i * 2 + 1 ] = sample * env * rightGain;

	}

	return out;

}

/**
 * Generates an interleaved 48 kHz stereo Float32 linear frequency sweep (chirp) PCM buffer.
 * @param {import('../index.d.ts').ChirpPcmOptions} [options] - Chirp sweep parameters.
 * @returns {Float32Array} Interleaved stereo PCM samples ready for writeHapticsPcm() or writeSpeakerPcm().
 */
export function generateChirpPcm( options = {} ) {

	const sampleRate = options.sampleRateHz > 0 ? options.sampleRateHz : 48000;
	const durationMs = Math.max( 1, options.durationMs ?? 180 );
	const frames = Math.max( 1, Math.round( ( durationMs / 1000 ) * sampleRate ) );
	const f0 = Math.max( 1, options.startFreqHz ?? 220 );
	const f1 = Math.max( 1, options.endFreqHz ?? 45 );
	const leftGain = Math.max( 0, Math.min( 1, options.leftGain ?? 0.85 ) );
	const rightGain = Math.max( 0, Math.min( 1, options.rightGain ?? 0.85 ) );
	const out = new Float32Array( frames * 2 );

	let phase = 0;
	const fadeFrames = Math.min( Math.floor( frames / 4 ), Math.round( 0.008 * sampleRate ) );
	for ( let i = 0; i < frames; i ++ ) {

		const t = i / frames;
		const instFreq = f0 + ( f1 - f0 ) * t;
		phase += ( 2 * Math.PI * instFreq ) / sampleRate;
		let env = 1;
		if ( fadeFrames > 0 ) {

			if ( i < fadeFrames ) env = i / fadeFrames;
			else if ( i > frames - fadeFrames ) env = ( frames - i ) / fadeFrames;

		}

		const s = Math.sin( phase ) * env;
		out[ i * 2 ] = s * leftGain;
		out[ i * 2 + 1 ] = s * rightGain;

	}

	return out;

}

/**
 * Extracts and resamples a Web Audio AudioBuffer into an interleaved 48 kHz stereo Float32Array.
 * @param {import('../index.d.ts').AudioBufferLike} audioBuffer - Decoded Web Audio buffer.
 * @param {number} [targetSampleRateHz=48000] - Target output sample rate in Hz.
 * @returns {Float32Array} Interleaved stereo Float32 PCM buffer.
 */
export function extractAudioBufferPcm( audioBuffer, targetSampleRateHz = 48000 ) {

	if ( ! audioBuffer || audioBuffer.length <= 0 || audioBuffer.numberOfChannels <= 0 ) {

		return new Float32Array( 0 );

	}

	const chL = audioBuffer.getChannelData( 0 );
	const chR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData( 1 ) : chL;
	const srcRate = audioBuffer.sampleRate > 0 ? audioBuffer.sampleRate : targetSampleRateHz;
	const ratio = srcRate / targetSampleRateHz;
	const outFrames = Math.max( 1, Math.round( audioBuffer.length / ratio ) );
	const out = new Float32Array( outFrames * 2 );

	for ( let i = 0; i < outFrames; i ++ ) {

		const srcPos = i * ratio;
		const idx0 = Math.min( audioBuffer.length - 1, Math.floor( srcPos ) );
		const idx1 = Math.min( audioBuffer.length - 1, idx0 + 1 );
		const frac = srcPos - idx0;
		out[ i * 2 ] = chL[ idx0 ] + ( chL[ idx1 ] - chL[ idx0 ] ) * frac;
		out[ i * 2 + 1 ] = chR[ idx0 ] + ( chR[ idx1 ] - chR[ idx0 ] ) * frac;

	}

	return out;

}
