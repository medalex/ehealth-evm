// SPDX-License-Identifier: GPL-3.0
/*
    Copyright 2021 0KIMS association.

    This file is generated with [snarkJS](https://github.com/iden3/snarkjs).

    snarkJS is a free software: you can redistribute it and/or modify it
    under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    snarkJS is distributed in the hope that it will be useful, but WITHOUT
    ANY WARRANTY; without even the implied warranty of MERCHANTABILITY
    or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public
    License for more details.

    You should have received a copy of the GNU General Public License
    along with snarkJS. If not, see <https://www.gnu.org/licenses/>.
*/

pragma solidity >=0.7.0 <0.9.0;

contract Groth16Verifier {
    // Scalar field size
    uint256 constant r    = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    // Base field size
    uint256 constant q   = 21888242871839275222246405745257275088696311157297823662689037894645226208583;

    // Verification Key data
    uint256 constant alphax  = 6613878492187479051836654784722745368344154632015419711826802168091617010432;
    uint256 constant alphay  = 19868875760978382366778639944126467239219062684743461112619965264517860392219;
    uint256 constant betax1  = 3071451039308194877892353590722274144282505933965170106311363602206311285244;
    uint256 constant betax2  = 3815325302125430043207011176509383806555612277842624321600377224047285705445;
    uint256 constant betay1  = 17785188758896732197675164049604745351643691232329546681467738861712103438664;
    uint256 constant betay2  = 8386547787178126058790088555766576526599269308939926243756298667994711184363;
    uint256 constant gammax1 = 11559732032986387107991004021392285783925812861821192530917403151452391805634;
    uint256 constant gammax2 = 10857046999023057135944570762232829481370756359578518086990519993285655852781;
    uint256 constant gammay1 = 4082367875863433681332203403145435568316851327593401208105741076214120093531;
    uint256 constant gammay2 = 8495653923123431417604973247489272438418190587263600148770280649306958101930;
    uint256 constant deltax1 = 8891574792778445498988584370952521976737410306229637965713780778371422133544;
    uint256 constant deltax2 = 6884342226033497203112674733302772142013027189094969592910184824207006608466;
    uint256 constant deltay1 = 6720307181244129523902758324693195712240423740851954105306335571912865377010;
    uint256 constant deltay2 = 7453101279700666887983580388835975633427415381120852948376592698657349249717;

    
    uint256 constant IC0x = 9929418445539050660491760941532592486805829224697981310070609299206361207716;
    uint256 constant IC0y = 14636420002263185983175364806819950756940246777399551962898481330028825800846;
    
    uint256 constant IC1x = 17743762536436122252896875614062404207442968830694472535541009853280608162432;
    uint256 constant IC1y = 8613048479180265440711943230048127487204028273857592845405739142044824431759;
    
    uint256 constant IC2x = 2247492352934402875662598747790354837213790367556444260578017818390989830370;
    uint256 constant IC2y = 5268585054068287311377301372327958255744002305480654739051872564051686205417;
    
    uint256 constant IC3x = 5346591202863852094695682716842652196974409311994042021707455627233029766632;
    uint256 constant IC3y = 18936952988452843640959650651185328871842787137790889990330535260029413186924;
    
    uint256 constant IC4x = 14337103734392747757045955269195612161537540688286788119497344024228006398288;
    uint256 constant IC4y = 11246989200747784545039058986907241602599502185044281031990930950074540598111;
    
    uint256 constant IC5x = 18747007485644431902332968708732988836130327337944525286197766772737401611507;
    uint256 constant IC5y = 17247054210707923534742135132026946847729689697597580690566946808021927004576;
    
    uint256 constant IC6x = 16728514084996932143408246078644620429075997888748803170488197518917572127140;
    uint256 constant IC6y = 7908408056196958745281976863696249094350413561550309602296253122193131785573;
    
    uint256 constant IC7x = 12798911818732829273340736591934213949037021734220809043966600999638854818738;
    uint256 constant IC7y = 7307723353430449401488141616874314419687544147741542826147468230141399508674;
    
    uint256 constant IC8x = 1442916965457509244717617894217390537176903658674456855774359256237895181061;
    uint256 constant IC8y = 5845831083036304027949347627061757340671767495423045135366818766614696442709;
    
    uint256 constant IC9x = 3643266335958473463108306886528645841175929434852109960287905642981860472388;
    uint256 constant IC9y = 12206832798623927821748016864618837223108609608605265715991843984362760706175;
    
    uint256 constant IC10x = 20582525608685932682773341598811017456265637234590585351209074943070369771554;
    uint256 constant IC10y = 2731213126904696291967145654054426292671112675567405509032516059474243033980;
    
    uint256 constant IC11x = 403017536832537545076906396340924995018521304984405996523158330392378543253;
    uint256 constant IC11y = 16782358758016164498844712689680474146714108762186708408678892107896208570472;
    
    uint256 constant IC12x = 5168147648716500612114265569425076529756268524376928700691434372645414631447;
    uint256 constant IC12y = 10841670462770549107049044346879095159184201285711740206957397182443865052437;
    
    uint256 constant IC13x = 17294077175674820498535547101236899174839948284154517803589872999129236031868;
    uint256 constant IC13y = 19066624545902176746810354499298494348790955891727403893313887397283147447259;
    
    uint256 constant IC14x = 6351439210826859885402090435927707386271937974485633306930789343423926728089;
    uint256 constant IC14y = 20451628910288338891317833486966695376041291384402762890112231436156078512965;
    
    uint256 constant IC15x = 6107158438887073307044073534575908820823765842193451134429336678414075220385;
    uint256 constant IC15y = 8561859966224604629005625108406802871135783448673130555987709235646497421657;
    
    uint256 constant IC16x = 15443121996147430560373976312371898859650981573329429715039753585582146882939;
    uint256 constant IC16y = 9624657832563225645418799783270393368316722502808108010760528625161023220470;
    
    uint256 constant IC17x = 10669693290034261568464924004662593013513774779266677989216154503452161012578;
    uint256 constant IC17y = 18252419519247145258944141826659120102264037365139100973096451647356324532251;
    
    uint256 constant IC18x = 21476601496072926534196507120853126946025575881898208796919230870667701312788;
    uint256 constant IC18y = 17411588946315585503041391399604612804591939883242724934624152465432518948070;
    
    uint256 constant IC19x = 9880898661565189197260922765441729572034881345979659211358176511558295638004;
    uint256 constant IC19y = 18066130421508341806216117289110997642086511045330869626739276290560989471991;
    
    uint256 constant IC20x = 17065260987909153032460377061320703972903614469112976157721162014292239538164;
    uint256 constant IC20y = 14975761848252237254936776958838044469630351364605670645091230808524172473596;
    
    uint256 constant IC21x = 20789132686522103564457505153318278597346352831613965616944194765600302277619;
    uint256 constant IC21y = 7253259207791244114144812302722277640141774600594055517633778941787319377979;
    
    uint256 constant IC22x = 16062145902396125441573768723800063041073762802908881334262060122547256443788;
    uint256 constant IC22y = 20684522239258431775117699612050894092830891001365414571905654990854139487548;
    
    uint256 constant IC23x = 21358038648885747439871152206485993316457099335572484944787321729066652358209;
    uint256 constant IC23y = 8522940993887269086328331342451736253175505999347000688551673707100620877681;
    
 
    // Memory data
    uint16 constant pVk = 0;
    uint16 constant pPairing = 128;

    uint16 constant pLastMem = 896;

    function verifyProof(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[23] calldata _pubSignals) public view returns (bool) {
        assembly {
            function checkField(v) {
                if iszero(lt(v, r)) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }
            
            // G1 function to multiply a G1 value(x,y) to value in an address
            function g1_mulAccC(pR, x, y, s) {
                let success
                let mIn := mload(0x40)
                mstore(mIn, x)
                mstore(add(mIn, 32), y)
                mstore(add(mIn, 64), s)

                success := staticcall(sub(gas(), 2000), 7, mIn, 96, mIn, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }

                mstore(add(mIn, 64), mload(pR))
                mstore(add(mIn, 96), mload(add(pR, 32)))

                success := staticcall(sub(gas(), 2000), 6, mIn, 128, pR, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }

            function checkPairing(pA, pB, pC, pubSignals, pMem) -> isOk {
                let _pPairing := add(pMem, pPairing)
                let _pVk := add(pMem, pVk)

                mstore(_pVk, IC0x)
                mstore(add(_pVk, 32), IC0y)

                // Compute the linear combination vk_x
                
                g1_mulAccC(_pVk, IC1x, IC1y, calldataload(add(pubSignals, 0)))
                
                g1_mulAccC(_pVk, IC2x, IC2y, calldataload(add(pubSignals, 32)))
                
                g1_mulAccC(_pVk, IC3x, IC3y, calldataload(add(pubSignals, 64)))
                
                g1_mulAccC(_pVk, IC4x, IC4y, calldataload(add(pubSignals, 96)))
                
                g1_mulAccC(_pVk, IC5x, IC5y, calldataload(add(pubSignals, 128)))
                
                g1_mulAccC(_pVk, IC6x, IC6y, calldataload(add(pubSignals, 160)))
                
                g1_mulAccC(_pVk, IC7x, IC7y, calldataload(add(pubSignals, 192)))
                
                g1_mulAccC(_pVk, IC8x, IC8y, calldataload(add(pubSignals, 224)))
                
                g1_mulAccC(_pVk, IC9x, IC9y, calldataload(add(pubSignals, 256)))
                
                g1_mulAccC(_pVk, IC10x, IC10y, calldataload(add(pubSignals, 288)))
                
                g1_mulAccC(_pVk, IC11x, IC11y, calldataload(add(pubSignals, 320)))
                
                g1_mulAccC(_pVk, IC12x, IC12y, calldataload(add(pubSignals, 352)))
                
                g1_mulAccC(_pVk, IC13x, IC13y, calldataload(add(pubSignals, 384)))
                
                g1_mulAccC(_pVk, IC14x, IC14y, calldataload(add(pubSignals, 416)))
                
                g1_mulAccC(_pVk, IC15x, IC15y, calldataload(add(pubSignals, 448)))
                
                g1_mulAccC(_pVk, IC16x, IC16y, calldataload(add(pubSignals, 480)))
                
                g1_mulAccC(_pVk, IC17x, IC17y, calldataload(add(pubSignals, 512)))
                
                g1_mulAccC(_pVk, IC18x, IC18y, calldataload(add(pubSignals, 544)))
                
                g1_mulAccC(_pVk, IC19x, IC19y, calldataload(add(pubSignals, 576)))
                
                g1_mulAccC(_pVk, IC20x, IC20y, calldataload(add(pubSignals, 608)))
                
                g1_mulAccC(_pVk, IC21x, IC21y, calldataload(add(pubSignals, 640)))
                
                g1_mulAccC(_pVk, IC22x, IC22y, calldataload(add(pubSignals, 672)))
                
                g1_mulAccC(_pVk, IC23x, IC23y, calldataload(add(pubSignals, 704)))
                

                // -A
                mstore(_pPairing, calldataload(pA))
                mstore(add(_pPairing, 32), mod(sub(q, calldataload(add(pA, 32))), q))

                // B
                mstore(add(_pPairing, 64), calldataload(pB))
                mstore(add(_pPairing, 96), calldataload(add(pB, 32)))
                mstore(add(_pPairing, 128), calldataload(add(pB, 64)))
                mstore(add(_pPairing, 160), calldataload(add(pB, 96)))

                // alpha1
                mstore(add(_pPairing, 192), alphax)
                mstore(add(_pPairing, 224), alphay)

                // beta2
                mstore(add(_pPairing, 256), betax1)
                mstore(add(_pPairing, 288), betax2)
                mstore(add(_pPairing, 320), betay1)
                mstore(add(_pPairing, 352), betay2)

                // vk_x
                mstore(add(_pPairing, 384), mload(add(pMem, pVk)))
                mstore(add(_pPairing, 416), mload(add(pMem, add(pVk, 32))))


                // gamma2
                mstore(add(_pPairing, 448), gammax1)
                mstore(add(_pPairing, 480), gammax2)
                mstore(add(_pPairing, 512), gammay1)
                mstore(add(_pPairing, 544), gammay2)

                // C
                mstore(add(_pPairing, 576), calldataload(pC))
                mstore(add(_pPairing, 608), calldataload(add(pC, 32)))

                // delta2
                mstore(add(_pPairing, 640), deltax1)
                mstore(add(_pPairing, 672), deltax2)
                mstore(add(_pPairing, 704), deltay1)
                mstore(add(_pPairing, 736), deltay2)


                let success := staticcall(sub(gas(), 2000), 8, _pPairing, 768, _pPairing, 0x20)

                isOk := and(success, mload(_pPairing))
            }

            let pMem := mload(0x40)
            mstore(0x40, add(pMem, pLastMem))

            // Validate that all evaluations ∈ F
            
            checkField(calldataload(add(_pubSignals, 0)))
            
            checkField(calldataload(add(_pubSignals, 32)))
            
            checkField(calldataload(add(_pubSignals, 64)))
            
            checkField(calldataload(add(_pubSignals, 96)))
            
            checkField(calldataload(add(_pubSignals, 128)))
            
            checkField(calldataload(add(_pubSignals, 160)))
            
            checkField(calldataload(add(_pubSignals, 192)))
            
            checkField(calldataload(add(_pubSignals, 224)))
            
            checkField(calldataload(add(_pubSignals, 256)))
            
            checkField(calldataload(add(_pubSignals, 288)))
            
            checkField(calldataload(add(_pubSignals, 320)))
            
            checkField(calldataload(add(_pubSignals, 352)))
            
            checkField(calldataload(add(_pubSignals, 384)))
            
            checkField(calldataload(add(_pubSignals, 416)))
            
            checkField(calldataload(add(_pubSignals, 448)))
            
            checkField(calldataload(add(_pubSignals, 480)))
            
            checkField(calldataload(add(_pubSignals, 512)))
            
            checkField(calldataload(add(_pubSignals, 544)))
            
            checkField(calldataload(add(_pubSignals, 576)))
            
            checkField(calldataload(add(_pubSignals, 608)))
            
            checkField(calldataload(add(_pubSignals, 640)))
            
            checkField(calldataload(add(_pubSignals, 672)))
            
            checkField(calldataload(add(_pubSignals, 704)))
            

            // Validate all evaluations
            let isValid := checkPairing(_pA, _pB, _pC, _pubSignals, pMem)

            mstore(0, isValid)
             return(0, 0x20)
         }
     }
 }
